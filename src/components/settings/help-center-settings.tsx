import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { AlertTriangle, CheckCircle2, Globe, Loader2, Plus } from "lucide-react";
import { db, functions } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { isTeamAdmin } from "@/services/teamMembers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type HelpCenterSettingsProps = {
  teamId: string | null;
  enableCustomDomains?: boolean;
};

type HelpCenterArticle = {
  id: string;
  title: string;
  slug: string;
  status: string;
  visibility: string;
  updatedAt?: Date | null;
};

type HelpCenterCategory = {
  id: string;
  name: string;
  slug: string;
  visibility: string;
  order: number;
};

const slugify = (value: string) =>
  (value || "")
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

type FirestoreDateLike = {
  toDate?: () => Date;
};

const formatDate = (value?: unknown) => {
  if (!value) return "";
  if (value instanceof Date) return value.toLocaleDateString();
  const maybeDate = value as FirestoreDateLike;
  if (typeof maybeDate.toDate === "function") {
    return maybeDate.toDate().toLocaleDateString();
  }
  const parsed = new Date(typeof value === "string" || typeof value === "number" ? value : "");
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString();
};

const sanitizeDomain = (value: string) => {
  let v = (value || "").trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "");
  v = v.split("/")[0] || "";
  return v;
};

export function HelpCenterSettings({
  teamId,
  enableCustomDomains = true
}: HelpCenterSettingsProps) {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminResolved, setAdminResolved] = useState(false);
  const [teamSnapshotReady, setTeamSnapshotReady] = useState(false);
  const [settings, setSettings] = useState({
    teamSlug: "",
    publicEnabled: true,
    widgetEnabled: true,
    customDomain: "",
    customDomainVerified: false,
    verificationToken: ""
  });
  const [domainInput, setDomainInput] = useState("");
  const [domainTouched, setDomainTouched] = useState(false);
  const [articles, setArticles] = useState<HelpCenterArticle[]>([]);
  const [categories, setCategories] = useState<HelpCenterCategory[]>([]);
  const [articleDraft, setArticleDraft] = useState({
    title: "",
    body: "",
    visibility: "public"
  });
  const [categoryDraft, setCategoryDraft] = useState({
    name: "",
    visibility: "public"
  });
  const [domainBusy, setDomainBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [articleBusy, setArticleBusy] = useState(false);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teamId) {
      setAdminResolved(true);
      setTeamSnapshotReady(true);
      return;
    }
    let unsubTeam = () => {};
    let unsubArticles = () => {};
    let unsubCategories = () => {};
    let active = true;
    setAdminResolved(false);
    setTeamSnapshotReady(false);

    const checkAdmin = async () => {
      if (!user?.uid) {
        if (active) {
          setIsAdmin(false);
          setAdminResolved(true);
        }
        return;
      }
      try {
        const admin = await isTeamAdmin(user.uid, teamId);
        if (active) setIsAdmin(admin);
      } catch {
        if (active) setIsAdmin(false);
      } finally {
        if (active) setAdminResolved(true);
      }
    };

    checkAdmin();

    unsubTeam = onSnapshot(doc(db, "teams", teamId), (snap) => {
      const data = snap.data() || {};
      const help = (data.knowledge?.helpCenter || {}) as Record<string, unknown>;
      const teamSlug = typeof help.teamSlug === "string" ? help.teamSlug : "";
      const customDomain = typeof help.customDomain === "string" ? help.customDomain : "";
      const verificationToken = typeof help.verificationToken === "string" ? help.verificationToken : "";
      const teamName = typeof data.name === "string" ? data.name : "";
      const derivedSlug = teamSlug || slugify(teamName || teamId);
      if (!active) return;
      setSettings({
        teamSlug: derivedSlug,
        publicEnabled: help.publicEnabled !== false,
        widgetEnabled: help.widgetEnabled !== false,
        customDomain,
        customDomainVerified: help.customDomainVerified === true,
        verificationToken
      });
      if (!domainTouched) {
        setDomainInput(customDomain);
      }
      setTeamSnapshotReady(true);
    });

    unsubArticles = onSnapshot(
      query(
        collection(db, "teams", teamId, "help_articles"),
        orderBy("updatedAt", "desc")
      ),
      (snap) => {
        if (!active) return;
        const next = snap.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            title: data.title || "",
            slug: data.slug || "",
            status: data.status || "draft",
            visibility: data.visibility || "public",
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : null
          };
        });
        setArticles(next);
      }
    );

    unsubCategories = onSnapshot(
      query(
        collection(db, "teams", teamId, "help_categories"),
        orderBy("order", "asc"),
        orderBy("name", "asc")
      ),
      (snap) => {
        if (!active) return;
        const next = snap.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            name: data.name || "",
            slug: data.slug || "",
            visibility: data.visibility || "public",
            order: data.order ?? 0
          };
        });
        setCategories(next);
      }
    );

    return () => {
      active = false;
      unsubTeam();
      unsubArticles();
      unsubCategories();
    };
  }, [teamId, user?.uid, domainTouched]);

  const publicUrl = useMemo(() => {
    if (settings.customDomainVerified && settings.customDomain) {
      return `https://${settings.customDomain}`;
    }
    if (!settings.teamSlug) return "";
    return `https://help.adealo.com/${settings.teamSlug}`;
  }, [settings.customDomain, settings.customDomainVerified, settings.teamSlug]);

  const domainDetails = useMemo(() => {
    const normalized = sanitizeDomain(domainInput || settings.customDomain || "");
    const parts = normalized.split(".").filter(Boolean);
    const isSubdomain = parts.length > 2;
    const hostLabel = normalized ? (isSubdomain ? parts[0] : "@") : "help";
    const txtHost = normalized
      ? hostLabel === "@"
        ? "_adealo-verify"
        : `_adealo-verify.${hostLabel}`
      : "_adealo-verify.help";
    const cnameTarget = "help.adealo.com";
    const status = !settings.customDomain
      ? "unconfigured"
      : settings.customDomainVerified
      ? "verified"
      : "dns_pending";
    return {
      normalized,
      isSubdomain,
      hostLabel,
      txtHost,
      cnameTarget,
      status
    };
  }, [domainInput, settings.customDomain, settings.customDomainVerified]);

  const handleToggle = async (field: "publicEnabled" | "widgetEnabled", value: boolean) => {
    if (!teamId) return;
    setError(null);
    try {
      const normalizedTeamSlug = slugify(settings.teamSlug || teamId);
      await updateDoc(doc(db, "teams", teamId), {
        "knowledge.helpCenter.teamSlug": normalizedTeamSlug,
        [`knowledge.helpCenter.${field}`]: value,
        "knowledge.helpCenter.updatedAt": serverTimestamp()
      });
    } catch (err) {
      console.error("Failed to update help center toggle:", err);
      setError("Failed to update help center settings.");
    }
  };

  const handleDomainCreate = async () => {
    if (!teamId || !domainInput.trim()) return;
    setDomainBusy(true);
    setError(null);
    try {
      const createDomain = httpsCallable(functions, "helpCenterDomainCreate");
      await createDomain({ teamId, customDomain: sanitizeDomain(domainInput) });
      setDomainTouched(false);
    } catch (err) {
      console.error("Failed to create help center domain:", err);
      setError("Unable to create verification token.");
    } finally {
      setDomainBusy(false);
    }
  };

  const handleDomainVerify = async () => {
    if (!teamId) return;
    setVerifyBusy(true);
    setError(null);
    try {
      const verifyDomain = httpsCallable(functions, "helpCenterDomainVerify");
      await verifyDomain({ teamId });
    } catch (err) {
      console.error("Failed to verify help center domain:", err);
      setError("Verification failed. Please check your DNS record.");
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCreateArticle = async () => {
    if (!teamId || !articleDraft.title.trim()) return;
    setArticleBusy(true);
    setError(null);
    try {
      const createArticle = httpsCallable(functions, "helpCenterArticleCreateHttp");
      await createArticle({
        teamId,
        article: {
          title: articleDraft.title.trim(),
          body: articleDraft.body || "",
          visibility: articleDraft.visibility
        }
      });
      setArticleDraft({ title: "", body: "", visibility: "public" });
    } catch (err) {
      console.error("Failed to create article:", err);
      setError("Failed to create article.");
    } finally {
      setArticleBusy(false);
    }
  };

  const handleCreateCategory = async () => {
    if (!teamId || !categoryDraft.name.trim()) return;
    setCategoryBusy(true);
    setError(null);
    try {
      const createCategory = httpsCallable(functions, "helpCenterCategoryCreateHttp");
      await createCategory({
        teamId,
        category: {
          name: categoryDraft.name.trim(),
          visibility: categoryDraft.visibility
        }
      });
      setCategoryDraft({ name: "", visibility: "public" });
    } catch (err) {
      console.error("Failed to create category:", err);
      setError("Failed to create category.");
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleToggleArticleStatus = async (article: HelpCenterArticle) => {
    if (!teamId) return;
    const nextStatus = article.status === "published" ? "draft" : "published";
    setStatusBusyId(article.id);
    setError(null);
    try {
      const updateArticle = httpsCallable(functions, "helpCenterArticleUpdateHttp");
      await updateArticle({
        teamId,
        articleId: article.id,
        updates: { status: nextStatus }
      });
    } catch (err) {
      console.error("Failed to update article:", err);
      setError("Failed to update article status.");
    } finally {
      setStatusBusyId(null);
    }
  };

  const isReady = adminResolved && teamSnapshotReady;

  if (!isReady) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Help Center
          </CardTitle>
          <CardDescription>Loading help center settings...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!teamId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Help Center</CardTitle>
          <CardDescription>Team not loaded yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Help Center</CardTitle>
          <CardDescription>Admin permissions are required to manage help content.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            Help Center
          </CardTitle>
          <CardDescription>Manage public and widget-only help articles.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              <AlertTriangle className="h-4 w-4" />
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border/50 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Public site</p>
                  <p className="text-xs text-muted-foreground">
                    Enable the public help center.
                  </p>
                </div>
                <Switch
                  checked={settings.publicEnabled}
                  onCheckedChange={(value) => handleToggle("publicEnabled", value)}
                />
              </div>
            </div>
            <div className="rounded-lg border border-border/50 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Widget help</p>
                  <p className="text-xs text-muted-foreground">
                    Allow widget-only articles.
                  </p>
                </div>
                <Switch
                  checked={settings.widgetEnabled}
                  onCheckedChange={(value) => handleToggle("widgetEnabled", value)}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-border/50 p-4">
            <p className="text-sm font-medium">Public URL</p>
            <p className="text-xs text-muted-foreground">
              {publicUrl || "Set a team slug to generate a URL."}
            </p>
          </div>

          {enableCustomDomains && (
            <div className="space-y-4 rounded-lg border border-border/50 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Custom domain</p>
                <p className="text-xs text-muted-foreground">
                  Connect a verified domain for the public help center.
                </p>
              </div>
              {domainDetails.status === "verified" ? (
                <Badge variant="secondary" className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified
                </Badge>
              ) : domainDetails.status === "dns_pending" ? (
                <Badge variant="outline">DNS pending</Badge>
              ) : (
                <Badge variant="outline">Unconfigured</Badge>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="help-domain">Domain</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="help-domain"
                  value={domainInput}
                  onChange={(event) => {
                    setDomainTouched(true);
                    setDomainInput(event.target.value);
                  }}
                  placeholder="help.customer.com"
                />
                <Button onClick={handleDomainCreate} disabled={domainBusy || !domainInput.trim()}>
                  {domainBusy ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Generating
                    </>
                  ) : (
                    "Generate token"
                  )}
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleDomainVerify}
                  disabled={verifyBusy || !settings.verificationToken}
                >
                  {verifyBusy ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Verifying
                    </>
                  ) : (
                    "Verify"
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                We recommend a subdomain like <span className="font-medium">help.yourcompany.com</span>.
                Both records below are required: CNAME makes the site live, TXT verifies ownership.
              </p>
            </div>

            {!!domainDetails.normalized && !domainDetails.isSubdomain && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                Apex domains (like company.com) require A/AAAA records. Use a subdomain instead.
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-border/50 bg-muted/30 p-3">
                <p className="text-xs font-medium">Step 1 — CNAME (connects the site)</p>
                <div className="mt-2 text-xs text-muted-foreground space-y-1">
                  <div>
                    Type: <span className="font-medium">CNAME</span>
                  </div>
                  <div>
                    Host: <span className="font-medium">{domainDetails.hostLabel}</span>
                  </div>
                  <div>
                    Value: <span className="font-medium">{domainDetails.cnameTarget}</span>
                  </div>
                </div>
              </div>
              <div className="rounded-md border border-border/50 bg-muted/30 p-3">
                <p className="text-xs font-medium">Step 2 — TXT (verifies ownership)</p>
                <div className="mt-2 text-xs text-muted-foreground space-y-1">
                  <div>
                    Type: <span className="font-medium">TXT</span>
                  </div>
                  <div>
                    Host: <span className="font-medium">{domainDetails.txtHost}</span>
                  </div>
                  <div>
                    Value:{" "}
                    <span className="font-medium">
                      {settings.verificationToken
                        ? `adealo-verify=${settings.verificationToken}`
                        : "Generate token to view"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              DNS changes can take 10–60 minutes to propagate. You can click Verify again anytime.
            </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Create article
          </CardTitle>
          <CardDescription>New articles are published immediately. You can unpublish anytime below.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="article-title">Title</Label>
            <Input
              id="article-title"
              value={articleDraft.title}
              onChange={(event) =>
                setArticleDraft((prev) => ({ ...prev, title: event.target.value }))
              }
              placeholder="Getting started with Adealo"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="article-body">Body (HTML or Markdown)</Label>
            <Textarea
              id="article-body"
              value={articleDraft.body}
              onChange={(event) =>
                setArticleDraft((prev) => ({ ...prev, body: event.target.value }))
              }
              rows={6}
            />
          </div>
          <div className="space-y-2">
            <Label>Visibility</Label>
            <Select
              value={articleDraft.visibility}
              onValueChange={(value) =>
                setArticleDraft((prev) => ({ ...prev, visibility: value }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="public">Public</SelectItem>
                <SelectItem value="widget_only">Widget only</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleCreateArticle} disabled={articleBusy || !articleDraft.title.trim()}>
            {articleBusy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating
              </>
            ) : (
              "Create article"
            )}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Articles</CardTitle>
          <CardDescription>Publish or draft your help content.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {articles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No articles yet.</p>
          ) : (
            articles.map((article) => {
              const articleUrl = publicUrl ? `${publicUrl}/articles/${article.slug}` : "";
              return (
                <div
                  key={article.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/50 p-3"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{article.title}</p>
                    <div className="text-xs text-muted-foreground">
                      {article.slug}
                      {article.updatedAt && ` • Updated ${formatDate(article.updatedAt)}`}
                    </div>
                    {articleUrl && (
                      <a
                        href={articleUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-cyan-500"
                      >
                        Open article
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{article.visibility}</Badge>
                    <Badge variant={article.status === "published" ? "secondary" : "outline"}>
                      {article.status}
                    </Badge>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleToggleArticleStatus(article)}
                      disabled={statusBusyId === article.id}
                    >
                      {statusBusyId === article.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : article.status === "published" ? (
                        "Unpublish"
                      ) : (
                        "Publish"
                      )}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Create category
          </CardTitle>
          <CardDescription>Group articles into clear sections.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="category-name">Name</Label>
            <Input
              id="category-name"
              value={categoryDraft.name}
              onChange={(event) =>
                setCategoryDraft((prev) => ({ ...prev, name: event.target.value }))
              }
              placeholder="Getting started"
            />
          </div>
          <div className="space-y-2">
            <Label>Visibility</Label>
            <Select
              value={categoryDraft.visibility}
              onValueChange={(value) =>
                setCategoryDraft((prev) => ({ ...prev, visibility: value }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="public">Public</SelectItem>
                <SelectItem value="widget_only">Widget only</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleCreateCategory} disabled={categoryBusy || !categoryDraft.name.trim()}>
            {categoryBusy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating
              </>
            ) : (
              "Create category"
            )}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Categories</CardTitle>
          <CardDescription>Organize articles with visibility controls.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {categories.length === 0 ? (
            <p className="text-sm text-muted-foreground">No categories yet.</p>
          ) : (
            categories.map((category) => (
              <div
                key={category.id}
                className="flex items-center justify-between rounded-lg border border-border/50 p-3"
              >
                <div>
                  <p className="text-sm font-medium">{category.name}</p>
                  <p className="text-xs text-muted-foreground">{category.slug}</p>
                </div>
                <Badge variant="outline">{category.visibility}</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
