import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { defineSecret } from "firebase-functions/params";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { OpenAI } from "openai";
import { Pinecone, type RecordMetadata } from "@pinecone-database/pinecone";
import * as mammoth from "mammoth";
import pdfParse from "pdf-parse";

if (!getApps().length) {
  initializeApp();
}
const db = getFirestore();

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const PINECONE_API_KEY = defineSecret("PINECONE_API_KEY");
const PINECONE_INDEX_NAME = defineSecret("PINECONE_INDEX_NAME");

const EMBEDDING_MODEL = process.env.RAG_EMBEDDING_MODEL || "text-embedding-3-small";
const CHUNK_SIZE = parseInt(process.env.RAG_CHUNK_SIZE || "900", 10);
const CHUNK_OVERLAP = parseInt(process.env.RAG_CHUNK_OVERLAP || "200", 10);

const normalizeText = (text: string) => text.replace(/\s+/g, " ").trim();

const chunkText = (text: string) => {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    chunks.push(text.slice(start, end));
    if (end === text.length) break;
    start = Math.max(0, end - CHUNK_OVERLAP);
  }
  return chunks;
};

const extractTextFromFile = async (fileName: string, buffer: Buffer) => {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "txt" || ext === "text") {
    return normalizeText(buffer.toString("utf-8"));
  }
  if (ext === "csv") {
    return normalizeText(buffer.toString("utf-8"));
  }
  if (ext === "pdf") {
    const result = await pdfParse(buffer);
    return normalizeText(result.text || "");
  }
  if (ext === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return normalizeText(result.value || "");
  }
  throw new Error(`Unsupported file type: ${ext}`);
};

async function downloadFile(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download file: ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export const onKnowledgeBaseUploadCreated = onDocumentCreated(
  "knowledgeBaseUploads/{uploadId}",
  async (event) => {
    const snap = (event as any).data?.after || (event as any).data;
    const data = snap?.data ? snap.data() : undefined;
    if (!data) return;

    if (!data.teamId || !data.fileUrl || !data.fileName) {
      logger.warn("Missing required upload fields", { uploadId: event.params.uploadId });
      return;
    }

    if (data.status && data.status !== "uploaded") {
      return;
    }

    const uploadRef = db.collection("knowledgeBaseUploads").doc(event.params.uploadId);

    try {
      await uploadRef.update({
        status: "processing",
        processingStartedAt: new Date().toISOString()
      });

      const fileBuffer = await downloadFile(data.fileUrl);
      const extractedText = await extractTextFromFile(data.fileName, fileBuffer);
      if (!extractedText) {
        throw new Error("No text extracted from document");
      }

      const chunks = chunkText(extractedText);
      const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() });
      const pinecone = new Pinecone({ apiKey: PINECONE_API_KEY.value() });
      const index = pinecone.index(PINECONE_INDEX_NAME.value());

      const vectors: Array<{
        id: string;
        values: number[];
        metadata: RecordMetadata;
      }> = [];

      for (let i = 0; i < chunks.length; i += 64) {
        const batch = chunks.slice(i, i + 64);
        const embeddings = await openai.embeddings.create({
          model: EMBEDDING_MODEL,
          input: batch
        });

        embeddings.data.forEach((item, idx) => {
          const chunkIndex = i + idx;
          const metadata: Record<string, string | number | boolean | string[]> = {
            text: batch[idx],
            doc_id: event.params.uploadId,
            chunk_index: chunkIndex,
            filename: data.fileName,
            updated_at: new Date().toISOString(),
            upload_id: event.params.uploadId
          };
          if (data.docType) metadata.docType = data.docType;
          if (data.productArea) metadata.productArea = data.productArea;
          if (data.language) metadata.language = data.language;

          vectors.push({
            id: `doc:${event.params.uploadId}:chunk:${chunkIndex}`,
            values: item.embedding,
            metadata: metadata as RecordMetadata
          });
        });
      }

      for (let i = 0; i < vectors.length; i += 100) {
        const batch = vectors.slice(i, i + 100);
        await index.namespace(data.teamId).upsert(batch);
      }

      await uploadRef.update({
        status: "indexed",
        chunkCount: chunks.length,
        indexedAt: new Date().toISOString()
      });
    } catch (error: any) {
      logger.error("KB ingestion failed", error);
      await uploadRef.update({
        status: "failed",
        error: error?.message || "Ingestion failed",
        failedAt: new Date().toISOString()
      });
    }
  }
);
