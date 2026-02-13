"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.onKnowledgeBaseUploadCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const v2_1 = require("firebase-functions/v2");
const params_1 = require("firebase-functions/params");
const app_1 = require("firebase-admin/app");
const firestore_2 = require("firebase-admin/firestore");
const openai_1 = require("openai");
const pinecone_1 = require("@pinecone-database/pinecone");
const mammoth = __importStar(require("mammoth"));
const pdf_parse_1 = __importDefault(require("pdf-parse"));
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)();
}
const db = (0, firestore_2.getFirestore)();
const OPENAI_API_KEY = (0, params_1.defineSecret)("OPENAI_API_KEY");
const PINECONE_API_KEY = (0, params_1.defineSecret)("PINECONE_API_KEY");
const PINECONE_INDEX_NAME = (0, params_1.defineSecret)("PINECONE_INDEX_NAME");
const EMBEDDING_MODEL = process.env.RAG_EMBEDDING_MODEL || "text-embedding-3-small";
const CHUNK_SIZE = parseInt(process.env.RAG_CHUNK_SIZE || "900", 10);
const CHUNK_OVERLAP = parseInt(process.env.RAG_CHUNK_OVERLAP || "200", 10);
const normalizeText = (text) => text.replace(/\s+/g, " ").trim();
const chunkText = (text) => {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + CHUNK_SIZE, text.length);
        chunks.push(text.slice(start, end));
        if (end === text.length)
            break;
        start = Math.max(0, end - CHUNK_OVERLAP);
    }
    return chunks;
};
const extractTextFromFile = async (fileName, buffer) => {
    const ext = (fileName.split(".").pop() || "").toLowerCase();
    if (ext === "txt" || ext === "text") {
        return normalizeText(buffer.toString("utf-8"));
    }
    if (ext === "csv") {
        return normalizeText(buffer.toString("utf-8"));
    }
    if (ext === "pdf") {
        const result = await (0, pdf_parse_1.default)(buffer);
        return normalizeText(result.text || "");
    }
    if (ext === "docx") {
        const result = await mammoth.extractRawText({ buffer });
        return normalizeText(result.value || "");
    }
    throw new Error(`Unsupported file type: ${ext}`);
};
async function downloadFile(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to download file: ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
}
exports.onKnowledgeBaseUploadCreated = (0, firestore_1.onDocumentCreated)("knowledgeBaseUploads/{uploadId}", async (event) => {
    const snap = event.data?.after || event.data;
    const data = snap?.data ? snap.data() : undefined;
    if (!data)
        return;
    if (!data.teamId || !data.fileUrl || !data.fileName) {
        v2_1.logger.warn("Missing required upload fields", { uploadId: event.params.uploadId });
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
        const openai = new openai_1.OpenAI({ apiKey: OPENAI_API_KEY.value() });
        const pinecone = new pinecone_1.Pinecone({ apiKey: PINECONE_API_KEY.value() });
        const index = pinecone.index(PINECONE_INDEX_NAME.value());
        const vectors = [];
        for (let i = 0; i < chunks.length; i += 64) {
            const batch = chunks.slice(i, i + 64);
            const embeddings = await openai.embeddings.create({
                model: EMBEDDING_MODEL,
                input: batch
            });
            embeddings.data.forEach((item, idx) => {
                const chunkIndex = i + idx;
                const metadata = {
                    text: batch[idx],
                    doc_id: event.params.uploadId,
                    chunk_index: chunkIndex,
                    filename: data.fileName,
                    updated_at: new Date().toISOString(),
                    upload_id: event.params.uploadId
                };
                if (data.docType)
                    metadata.docType = data.docType;
                if (data.productArea)
                    metadata.productArea = data.productArea;
                if (data.language)
                    metadata.language = data.language;
                vectors.push({
                    id: `doc:${event.params.uploadId}:chunk:${chunkIndex}`,
                    values: item.embedding,
                    metadata: metadata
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
    }
    catch (error) {
        v2_1.logger.error("KB ingestion failed", error);
        await uploadRef.update({
            status: "failed",
            error: error?.message || "Ingestion failed",
            failedAt: new Date().toISOString()
        });
    }
});
//# sourceMappingURL=knowledge-ingest.js.map