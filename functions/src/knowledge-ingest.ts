import { onDocumentCreated, onDocumentDeleted } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { defineSecret } from "firebase-functions/params";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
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

const intFromEnv = (name: string, fallback: number, min: number, max: number) => {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  const parsed = Math.floor(raw);
  if (parsed < min) return min;
  if (parsed > max) return max;
  return parsed;
};

const EMBEDDING_MODEL = process.env.RAG_EMBEDDING_MODEL || "text-embedding-3-small";
const CHUNK_SIZE = intFromEnv("RAG_CHUNK_SIZE", 900, 200, 4000);
const CHUNK_OVERLAP = Math.min(
  intFromEnv("RAG_CHUNK_OVERLAP", 200, 0, 1200),
  Math.floor(CHUNK_SIZE * 0.5)
);
const MIN_CHUNK_CHARS = intFromEnv("RAG_MIN_CHUNK_CHARS", 80, 20, 500);
const MAX_EXTRACTED_CHARS = intFromEnv("RAG_MAX_EXTRACTED_CHARS", 250_000, 10_000, 2_000_000);
const MAX_CHUNKS = intFromEnv("RAG_MAX_CHUNKS", 400, 10, 5_000);
const EMBEDDING_BATCH_SIZE = intFromEnv("RAG_EMBEDDING_BATCH_SIZE", 64, 1, 96);
const UPSERT_BATCH_SIZE = intFromEnv("RAG_UPSERT_BATCH_SIZE", 100, 1, 500);
const DOWNLOAD_TIMEOUT_MS = intFromEnv("RAG_DOWNLOAD_TIMEOUT_MS", 45_000, 5_000, 180_000);

const normalizeText = (text: string) =>
  (text || "")
    .replace(/\r/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[ \u00A0]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const chunkText = (text: string) => {
  const chunks: string[] = [];
  const source = normalizeText(text);
  let start = 0;
  let truncatedByChunkLimit = false;

  while (start < source.length) {
    if (chunks.length >= MAX_CHUNKS) {
      truncatedByChunkLimit = true;
      break;
    }

    let end = Math.min(start + CHUNK_SIZE, source.length);
    if (end < source.length) {
      const boundary = source.lastIndexOf(" ", end);
      if (boundary > start + MIN_CHUNK_CHARS) {
        end = boundary;
      }
    }

    const chunk = normalizeText(source.slice(start, end));
    if (chunk.length >= MIN_CHUNK_CHARS || end >= source.length) {
      chunks.push(chunk);
    }

    if (end >= source.length) break;
    const next = Math.max(0, end - CHUNK_OVERLAP);
    start = next > start ? next : end;
  }

  return { chunks, truncatedByChunkLimit };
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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } finally {
    clearTimeout(timeout);
  }
}

async function downloadStorageFile(filePath: string): Promise<Buffer> {
  const normalizedPath = String(filePath || "").replace(/^\/+/, "");
  if (!normalizedPath) {
    throw new Error("Missing storage file path");
  }
  const [buffer] = await getStorage().bucket().file(normalizedPath).download();
  return buffer;
}

export const onKnowledgeBaseUploadCreated = onDocumentCreated(
  "knowledgeBaseUploads/{uploadId}",
  async (event) => {
    const snapshot = (event.data as any)?.after ?? event.data;
    const data = snapshot?.data ? snapshot.data() : undefined;
    if (!data) return;

    if (!data.teamId || !data.fileName || (!data.filePath && !data.fileUrl)) {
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

      let fileBuffer: Buffer;
      if (data.filePath) {
        try {
          fileBuffer = await downloadStorageFile(String(data.filePath));
        } catch (error: any) {
          if (!data.fileUrl) throw error;
          logger.warn("KB storage path download failed; falling back to URL", {
            uploadId: event.params.uploadId,
            filePath: data.filePath,
            error: error?.message || error
          });
          fileBuffer = await downloadFile(data.fileUrl);
        }
      } else {
        fileBuffer = await downloadFile(data.fileUrl);
      }
      const extractedText = await extractTextFromFile(data.fileName, fileBuffer);
      if (!extractedText) {
        throw new Error("No text extracted from document");
      }

      const truncatedByCharLimit = extractedText.length > MAX_EXTRACTED_CHARS;
      const boundedText = truncatedByCharLimit
        ? extractedText.slice(0, MAX_EXTRACTED_CHARS)
        : extractedText;
      const { chunks, truncatedByChunkLimit } = chunkText(boundedText);
      if (chunks.length === 0) {
        throw new Error("No usable chunks extracted from document");
      }

      const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() });
      const pinecone = new Pinecone({ apiKey: PINECONE_API_KEY.value() });
      const index = pinecone.index(PINECONE_INDEX_NAME.value());

      const vectors: Array<{
        id: string;
        values: number[];
        metadata: RecordMetadata;
      }> = [];

      for (let i = 0; i < chunks.length; i += EMBEDDING_BATCH_SIZE) {
        const batch = chunks.slice(i, i + EMBEDDING_BATCH_SIZE);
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
            team_id: data.teamId,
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

      for (let i = 0; i < vectors.length; i += UPSERT_BATCH_SIZE) {
        const batch = vectors.slice(i, i + UPSERT_BATCH_SIZE);
        await index.namespace(data.teamId).upsert(batch);
      }

      await uploadRef.update({
        status: "indexed",
        chunkCount: chunks.length,
        characterCount: boundedText.length,
        chunkSize: CHUNK_SIZE,
        chunkOverlap: CHUNK_OVERLAP,
        embeddingModel: EMBEDDING_MODEL,
        truncated: truncatedByCharLimit || truncatedByChunkLimit,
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

export const onKnowledgeBaseUploadDeleted = onDocumentDeleted(
  "knowledgeBaseUploads/{uploadId}",
  async (event) => {
    const snapshot = (event.data as any)?.before ?? event.data;
    const data = snapshot?.data ? snapshot.data() : undefined;
    if (!data?.teamId) return;

    const chunkCount = Number(data.chunkCount || 0);
    if (!Number.isFinite(chunkCount) || chunkCount <= 0) return;

    try {
      const pinecone = new Pinecone({ apiKey: PINECONE_API_KEY.value() });
      const index = pinecone.index(PINECONE_INDEX_NAME.value());
      const namespace = index.namespace(data.teamId);

      const ids = Array.from(
        { length: Math.floor(chunkCount) },
        (_, i) => `doc:${event.params.uploadId}:chunk:${i}`
      );

      for (let i = 0; i < ids.length; i += UPSERT_BATCH_SIZE) {
        const batch = ids.slice(i, i + UPSERT_BATCH_SIZE);
        await namespace.deleteMany(batch);
      }
    } catch (error: any) {
      logger.error("KB vector cleanup failed", {
        uploadId: event.params.uploadId,
        teamId: data?.teamId,
        error: error?.message || error
      });
    }
  }
);
