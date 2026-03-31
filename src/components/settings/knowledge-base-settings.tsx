import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { FileText, Loader2, UploadCloud } from "lucide-react";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { uploadMultipleFiles } from "@/services/fileUpload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { getAIEntitlement } from "@/services/entitlements";

type KnowledgeUpload = {
  id: string;
  fileName: string;
  fileUrl: string;
  docType: string;
  productArea: string;
  language: string;
  status: string;
  createdAt?: Date | null;
};

const DOC_TYPES = [
  "pricing",
  "policy",
  "faq",
  "product",
  "sales",
  "support",
  "security",
  "legal"
];

const PRODUCT_AREAS = [
  "billing",
  "integrations",
  "onboarding",
  "analytics",
  "security",
  "api",
  "general"
];

const KB_ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel"
]);
const KB_ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "txt", "text", "csv"]);

const getFileExtension = (name: string) => {
  const ext = (name.split(".").pop() || "").trim().toLowerCase();
  return ext;
};

const isKnowledgeFileAllowed = (file: File) => {
  const ext = getFileExtension(file.name);
  if (!KB_ALLOWED_EXTENSIONS.has(ext)) return false;
  if (!file.type) return true;
  if (file.type === "application/vnd.ms-excel") {
    // Browsers often label CSV as application/vnd.ms-excel.
    return ext === "csv";
  }
  return KB_ALLOWED_TYPES.has(file.type);
};

type KnowledgeBaseSettingsProps = {
  teamId: string | null;
};

export function KnowledgeBaseSettings({ teamId }: KnowledgeBaseSettingsProps) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;
  const [uploads, setUploads] = useState<KnowledgeUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [docType, setDocType] = useState<string>("faq");
  const [productArea, setProductArea] = useState<string>("general");
  const [language, setLanguage] = useState<string>("en");
  const [healthQuestions, setHealthQuestions] = useState("");
  const [healthScore, setHealthScore] = useState<number | null>(null);
  const [healthTotal, setHealthTotal] = useState<number | null>(null);
  const [healthHitCount, setHealthHitCount] = useState<number | null>(null);
  const [healthGaps, setHealthGaps] = useState<string[]>([]);
  const [healthLastRun, setHealthLastRun] = useState<string | null>(null);
  const [healthRunning, setHealthRunning] = useState(false);
  const [aiAccess, setAiAccess] = useState(false);
  const [billingIssue, setBillingIssue] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !teamId) {
      setUploads([]);
      setHealthQuestions("");
      setHealthScore(null);
      setHealthTotal(null);
      setHealthHitCount(null);
      setHealthGaps([]);
      setHealthLastRun(null);
      setAiAccess(false);
      setBillingIssue(false);
      setLoading(false);
      return;
    }

    let unsubscribeUploads = () => {};
    let unsubscribeTeam = () => {};
    setLoading(true);

    const uploadsQuery = query(
      collection(db, "knowledgeBaseUploads"),
      where("teamId", "==", teamId),
      orderBy("createdAt", "desc")
    );

    unsubscribeUploads = onSnapshot(uploadsQuery, (snapshot) => {
      const nextUploads: KnowledgeUpload[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          fileName: data.fileName,
          fileUrl: data.fileUrl,
          docType: data.docType,
          productArea: data.productArea,
          language: data.language,
          status: data.status,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null
        };
      });
      setUploads(nextUploads);
    });

    const teamRef = doc(db, "teams", teamId);
    unsubscribeTeam = onSnapshot(teamRef, (teamSnap) => {
      const teamData = teamSnap.data();
      const questions = (teamData?.knowledge_health_questions || []) as string[];
      setHealthQuestions(questions.join("\n"));
      setHealthScore(teamData?.knowledge_health_score ?? null);
      setHealthTotal(teamData?.knowledge_health_total ?? null);
      setHealthHitCount(teamData?.knowledge_health_hit_count ?? null);
      setHealthGaps(teamData?.knowledge_health_gaps || []);
      setHealthLastRun(teamData?.knowledge_health_last_run || null);
      const { canUseAI, billingBlocked } = getAIEntitlement(teamData);
      setBillingIssue(billingBlocked);
      setAiAccess(canUseAI);
      setLoading(false);
    }, (err) => {
      console.error("Failed to load team knowledge state:", err);
      setLoading(false);
    });

    return () => {
      unsubscribeUploads();
      unsubscribeTeam();
    };
  }, [userId, teamId]);

  const canUpload = useMemo(() => {
    return !!teamId && selectedFiles.length > 0 && !uploading;
  }, [teamId, selectedFiles, uploading]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    setSelectedFiles(files);
    setUploadError(null);
  };

  const handleUpload = async () => {
    if (!teamId || selectedFiles.length === 0) return;

    const invalidFile = selectedFiles.find((file) => !isKnowledgeFileAllowed(file));
    if (invalidFile) {
      setUploadError(`File type not allowed: ${invalidFile.name}. Use PDF, DOCX, TXT, or CSV.`);
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await uploadMultipleFiles(
        selectedFiles,
        `knowledge-base/${teamId}`,
        { validateFileType: isKnowledgeFileAllowed }
      );

      await Promise.all(
        uploaded.map((file, index) =>
          addDoc(collection(db, "knowledgeBaseUploads"), {
            teamId,
            userId: userId || "unknown",
            fileName: file.name,
            fileUrl: file.url,
            filePath: file.path,
            fileSize: selectedFiles[index]?.size || 0,
            contentType: file.contentType || selectedFiles[index]?.type || "",
            docType,
            productArea,
            language,
            status: "uploaded",
            createdAt: serverTimestamp()
          })
        )
      );

      setSelectedFiles([]);
      const input = document.getElementById("knowledge-upload") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (err) {
      console.error("Upload failed:", err);
      setUploadError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveQuestions = async () => {
    if (!teamId) return;
    const questions = healthQuestions
      .split("\n")
      .map((q) => q.trim())
      .filter(Boolean)
      .slice(0, 25);

    try {
      await updateDoc(doc(db, "teams", teamId), {
        knowledge_health_questions: questions
      });
    } catch (err) {
      console.error("Failed to save questions:", err);
      alert("Failed to save questions. Please try again.");
    }
  };

  const handleRunHealthCheck = async () => {
    if (!teamId) return;
    setHealthRunning(true);
    try {
      const runHealthCheck = httpsCallable(functions, "runKnowledgeHealthCheck");
      await runHealthCheck({ teamId });
    } catch (err) {
      console.error("Failed to run health check:", err);
      alert("Health check failed. Please try again.");
    } finally {
      setHealthRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!aiAccess && (
        <Card className="border-amber-200 bg-amber-50">
          <CardHeader>
            <CardTitle>Knowledge Builder</CardTitle>
            <CardDescription>
              {billingIssue
                ? "Payment failed. AI features are disabled until billing is updated."
                : "Upgrade to Autonomous to unlock the Knowledge Builder and AI analytics."}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {aiAccess && (
        <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UploadCloud className="h-5 w-5" />
            Upload documents
          </CardTitle>
          <CardDescription>
            Add files to the knowledge queue. They will be chunked and indexed for retrieval.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Document type</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Product area</Label>
              <Select value={productArea} onValueChange={setProductArea}>
                <SelectTrigger>
                  <SelectValue placeholder="Select area" />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_AREAS.map((area) => (
                    <SelectItem key={area} value={area}>
                      {area}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Language</Label>
              <Input
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                placeholder="en"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="knowledge-upload">Files</Label>
            <Input
              id="knowledge-upload"
              type="file"
              multiple
              onChange={handleFileChange}
            />
            <p className="text-xs text-muted-foreground">
              Supported formats: PDF, DOCX, TXT, CSV. Max 10MB each.
            </p>
            {uploadError && (
              <p className="text-xs text-red-500">{uploadError}</p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button onClick={handleUpload} disabled={!canUpload}>
              {uploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                "Upload to knowledge base"
              )}
            </Button>
            {selectedFiles.length > 0 && (
              <span className="text-sm text-muted-foreground">
                {selectedFiles.length} file(s) selected
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Recent uploads
          </CardTitle>
          <CardDescription>
            Track what has been uploaded for ingestion.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {uploads.length === 0 ? (
            <p className="text-sm text-muted-foreground">No uploads yet.</p>
          ) : (
            uploads.slice(0, 8).map((upload) => (
              <div key={upload.id} className="flex items-center justify-between rounded-lg border border-border/50 p-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{upload.fileName}</p>
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span>{upload.docType}</span>
                    <span>•</span>
                    <span>{upload.productArea}</span>
                    <span>•</span>
                    <span>{upload.language}</span>
                    {upload.createdAt && (
                      <>
                        <span>•</span>
                        <span>{upload.createdAt.toLocaleDateString()}</span>
                      </>
                    )}
                  </div>
                </div>
                <Badge variant="secondary">{upload.status}</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Knowledge health</CardTitle>
          <CardDescription>
            Track retrieval quality with a short list of key questions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="health-questions">Key questions (one per line)</Label>
            <Textarea
              id="health-questions"
              value={healthQuestions}
              onChange={(event) => setHealthQuestions(event.target.value)}
              rows={6}
              placeholder="What is your pricing?\nHow do I reset my password?\nDo you offer SOC 2?"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={handleSaveQuestions}>
              Save questions
            </Button>
            <Button onClick={handleRunHealthCheck} disabled={healthRunning}>
              {healthRunning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Running...
                </>
              ) : (
                "Run health check"
              )}
            </Button>
            {healthLastRun && (
              <span className="text-sm text-muted-foreground">
                Last run: {new Date(healthLastRun).toLocaleString()}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-border/50 p-4">
              <p className="text-xs text-muted-foreground">Score</p>
              <p className="text-2xl font-semibold">
                {healthScore !== null ? `${healthScore}%` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border/50 p-4">
              <p className="text-xs text-muted-foreground">Hits</p>
              <p className="text-2xl font-semibold">
                {healthHitCount !== null && healthTotal !== null
                  ? `${healthHitCount}/${healthTotal}`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border/50 p-4">
              <p className="text-xs text-muted-foreground">Gaps</p>
              {healthGaps.length > 0 ? (
                <div className="mt-2 space-y-1 text-sm">
                  {healthGaps.map((gap, index) => (
                    <p key={`${gap}-${index}`} className="text-muted-foreground">
                      {gap}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground mt-2">—</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
        </>
      )}
    </div>
  );
}
