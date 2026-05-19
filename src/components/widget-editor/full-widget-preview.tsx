import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Widget } from "./widget-types";
import { Card, CardContent } from "@/components/ui/card";
import baseCss from "./preview-styles/base.css?raw";
import uiCss from "./preview-styles/ui.css?raw";
import chatCss from "./preview-styles/chat.css?raw";
import previewOverrides from "./preview-styles/preview-overrides.css?raw";

interface FullWidgetPreviewProps {
  widget: Widget;
  className?: string;
  previewState?: "initial" | "expanded" | "confirmation";
  theme?: "light" | "dark";
  previewScenario?: "lead" | "support" | "handoff";
  previewMode?: "visitor" | "messages" | "conversation" | "help";
}

type Rgb = { r: number; g: number; b: number };

const hexToRgb = (value?: string): Rgb | null => {
  if (!value) return null;
  const hex = value.replace("#", "").trim();
  if (hex.length === 3) {
    const r = Number.parseInt(hex[0] + hex[0], 16);
    const g = Number.parseInt(hex[1] + hex[1], 16);
    const b = Number.parseInt(hex[2] + hex[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  if (hex.length !== 6) return null;
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
};

const toRgbString = (value: string, fallback: string) => {
  const rgb = hexToRgb(value);
  return rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : fallback;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const getContrastText = (hexColor?: string): string => {
  const rgb = hexToRgb(hexColor);
  if (!rgb) return "#FFFFFF";
  const luminance = (0.299 * rgb.r) + (0.587 * rgb.g) + (0.114 * rgb.b);
  return luminance > 165 ? "#0F172A" : "#FFFFFF";
};

const getDarkSurface = (hexColor?: string): string => {
  const rgb = hexToRgb(hexColor);
  if (!rgb) return "#111318";
  const luminance = (0.299 * rgb.r) + (0.587 * rgb.g) + (0.114 * rgb.b);
  return luminance > 120 ? "#111318" : "#111318";
};

const getPreviewStatus = (widget: Widget): string => {
  if (widget.behavior?.showAvailabilityStatus === false || widget.features?.showAvailabilityStatus === false) {
    return "";
  }
  return widget.chatConfig?.responseTime || "Usually replies in a few minutes";
};

const resolveHomeStyle = (widget: Widget): "hero" | "clean" => {
  return widget.design.homeStyle === "hero" || widget.design.homeStyle === "clean"
    ? widget.design.homeStyle
    : "hero";
};

const resolveFooterNavScope = (widget: Widget): "home_help" | "none" | "all" => {
  const scope = widget.behavior?.footerNavScope;
  if (scope === "home_help" || scope === "none" || scope === "all") return scope;
  return "home_help";
};

const DEFAULT_HOME_HEADING_PRIMARY = "Hey there";
const DEFAULT_HOME_HEADING_SECONDARY = "How can we help?";

const resolveHomeHeadings = (widget: Widget) => {
  const configuredPrimary = widget.content.welcomeMessagePrimary?.trim();
  const configuredSecondary = widget.content.welcomeMessageSecondary?.trim();

  if (configuredPrimary || configuredSecondary) {
    return {
      primary: configuredPrimary || DEFAULT_HOME_HEADING_PRIMARY,
      secondary: configuredSecondary || DEFAULT_HOME_HEADING_SECONDARY
    };
  }

  const headingRaw =
    widget.content.welcomeMessage?.trim() ||
    `${DEFAULT_HOME_HEADING_PRIMARY}\n${DEFAULT_HOME_HEADING_SECONDARY}`;
  const headingLines = headingRaw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    primary: headingLines[0] || DEFAULT_HOME_HEADING_PRIMARY,
    secondary: headingLines[1] || DEFAULT_HOME_HEADING_SECONDARY
  };
};

export function FullWidgetPreview({
  widget,
  className,
  previewState = "expanded",
  theme = "light",
  previewScenario = "lead",
  previewMode = "visitor"
}: FullWidgetPreviewProps): React.ReactElement {
  const isDarkTheme = theme === "dark";
  const hostRef = useRef<HTMLDivElement>(null);
  const homeContentRef = useRef<HTMLDivElement>(null);
  const [shadowRoot, setShadowRoot] = useState<ShadowRoot | null>(null);
  const [isOpen, setIsOpen] = useState(previewState !== "initial");
  const [activePreviewMode, setActivePreviewMode] = useState<"visitor" | "messages" | "conversation" | "help">(previewMode);
  const [previewDraft, setPreviewDraft] = useState("");
  const [homeCanScroll, setHomeCanScroll] = useState(false);
  const [homeLogoFailed, setHomeLogoFailed] = useState(false);
  const [headerLogoFailed, setHeaderLogoFailed] = useState(false);

  useEffect(() => {
    if (!hostRef.current) return;
    const root = hostRef.current.shadowRoot ?? hostRef.current.attachShadow({ mode: "open" });
    setShadowRoot(root);
  }, []);

  const styleText = useMemo(
    () => `${baseCss}\n${uiCss}\n${chatCss}\n${previewOverrides}`,
    []
  );

  useEffect(() => {
    if (!shadowRoot) return;
    let styleElement = shadowRoot.querySelector<HTMLStyleElement>(
      "#widget-preview-style"
    );
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = "widget-preview-style";
      shadowRoot.appendChild(styleElement);
    }
    styleElement.textContent = styleText;
  }, [shadowRoot, styleText]);

  useEffect(() => {
    setIsOpen(previewState !== "initial");
  }, [previewState]);

  useEffect(() => {
    setActivePreviewMode(previewMode);
  }, [previewMode]);

  const previewVars = useMemo(() => {
    const design = widget.design;
    const primary = design.primaryColor || "#4588F3";
    const primaryDark = design.hoverColor || "#3A72D1";
    const secondary = design.secondaryColor || "#FFFFFF";
    const isDark = theme === "dark";
    const darkBase = getDarkSurface(design.secondaryColor);
    const background = isDark ? darkBase : (design.backgroundColor || "#FFFFFF");
    const textPrimary = design.textColor || "#0F172A";
    const textSecondary = "#667085";
    const textLight = "#FFFFFF";
    const borderRadius = clamp(Number(design.borderRadius ?? 16), 10, 24);
    const launcherSize = design.launcher?.size ?? 48;
    const launcherIconColor = design.launcher?.iconColor || getContrastText(primary);

    const chatHeader = isDark ? "#0B1220" : "#FFFFFF";
    const inputBar = isDark ? "#0B1220" : "#FFFFFF";
    const bubbleBot = isDark ? "#1F2937" : "#F8FAFC";
    const bubbleBorder = isDark ? "rgba(148,163,184,0.2)" : "rgba(15, 23, 42, 0.10)";
    const widgetBorder = bubbleBorder;

    return {
      "--primary": primary,
      "--primary-dark": primaryDark,
      "--accent": secondary,
      "--background": background,
      "--background-dark": "#0A0E17",
      "--dark-base": darkBase,
      "--bubble-user": primary,
      "--bubble-bot": bubbleBot,
      "--bubble-bot-dark": bubbleBot,
      "--bubble-border": bubbleBorder,
      "--text-primary": textPrimary,
      "--text-secondary": textSecondary,
      "--text-light": textLight,
      "--border": "#E2E8F0",
      "--border-dark": "#374151",
      "--chat-header": chatHeader,
      "--chat-header-border": bubbleBorder,
      "--chat-input-border": bubbleBorder,
      "--widget-border": widgetBorder,
      "--input-bar": inputBar,
      "--input-text": textPrimary,
      "--options-background": background,
      "--options-border": bubbleBorder,
      "--font-family": design.fontFamily || "Inter",
      "--launcher-size": `${launcherSize}px`,
      "--launcher-shape": design.launcher?.shape === "rounded-square" ? "square" : "circle",
      "--launcher-icon-color": launcherIconColor,
      "--radius-lg": `${borderRadius}px`,
      "--radius-md": `${Math.max(10, Math.round(borderRadius * 0.7))}px`,
      "--radius-sm": `${Math.max(6, Math.round(borderRadius * 0.45))}px`,
      "--primary-rgb": toRgbString(primary, "69, 136, 243"),
      "--primary-dark-rgb": toRgbString(primaryDark, "58, 114, 209"),
      "--accent-rgb": toRgbString(secondary, "255, 255, 255"),
      "--text-primary-rgb": toRgbString(textPrimary, "15, 23, 42"),
      "--text-light-rgb": toRgbString(textLight, "255, 255, 255"),
      "--text-secondary-rgb": toRgbString(textSecondary, "102, 112, 133"),
      "--border-rgb": "226, 232, 240",
      "--background-rgb": toRgbString(background, "255, 255, 255"),
      "--dark-base-rgb": toRgbString(darkBase, "11, 18, 32"),
      "--bubble-user-rgb": toRgbString(primary, "69, 136, 243"),
      "--bubble-bot-rgb": toRgbString(bubbleBot, "248, 250, 252"),
      "--home-hero-start": primary,
      "--home-hero-end": primaryDark
    } as React.CSSProperties;
  }, [theme, widget.design]);

  const teamName =
    widget.chatConfig?.teamName ||
    widget.content.hostName ||
    widget.content.title ||
    "Support Team";
  const lightLogo =
    widget.content.hostPhotoLight?.trim() ||
    widget.content.hostPhoto?.trim() ||
    "";
  const darkLogo =
    widget.content.hostPhotoDark?.trim() ||
    widget.content.hostPhoto?.trim() ||
    lightLogo;
  const activeLogo = isDarkTheme ? darkLogo || lightLogo : lightLogo || darkLogo;
  const homeLogo = activeLogo;
  const subtitle = getPreviewStatus(widget) || widget.content.hostTitle || "Support";
  const welcomeTitle = widget.content.greeting || widget.content.welcomeMessage || "How can we help?";
  const homeHeadings = resolveHomeHeadings(widget);
  const homeHeadingPrimary = homeHeadings.primary;
  const homeHeadingSecondary = homeHeadings.secondary;
  const inputPlaceholder =
    widget.chatConfig?.inputPlaceholder || "Type your message...";
  const startConversationLabel =
    widget.chatConfig?.startConversationLabel?.trim() || "Start conversation";
  const showHelp = widget.features?.helpSearch !== false;
  const showDemo = widget.features?.scheduleDemo === true;
  const statusText = getPreviewStatus(widget);
  const homeStyle = resolveHomeStyle(widget);
  const footerNavScope = resolveFooterNavScope(widget);
  const configuredCta = widget.content.ctaText?.trim() || "";
  const hasRecentConversation = previewScenario !== "lead";
  const ctaLabel = hasRecentConversation
    ? "Continue conversation"
    : (configuredCta && !/^get\s*started$/i.test(configuredCta)
      ? configuredCta
      : "Start conversation");
  const ctaMeta = hasRecentConversation
    ? "See latest reply"
    : (
      widget.content.description?.trim() ||
      statusText ||
      "Usually replies in a few minutes"
    );
  const primaryTextColor = getContrastText(widget.design.primaryColor);
  const showFooterNav =
    footerNavScope === "all" || (footerNavScope === "home_help" && activePreviewMode !== "conversation");

  useEffect(() => {
    setHomeLogoFailed(false);
    setHeaderLogoFailed(false);
  }, [homeLogo, activeLogo]);

  useEffect(() => {
    if (activePreviewMode !== "visitor") {
      setHomeCanScroll(false);
      return;
    }
    const node = homeContentRef.current;
    if (!node) return;

    const updateScrollState = () => {
      const canScroll = node.scrollHeight - node.clientHeight > 2;
      setHomeCanScroll(canScroll);
    };

    const frame = window.requestAnimationFrame(updateScrollState);
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(node);
    Array.from(node.children).forEach(child => observer.observe(child as Element));
    window.addEventListener("resize", updateScrollState);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [
    activePreviewMode,
    showDemo,
    showHelp,
    hasRecentConversation,
    homeStyle,
    homeHeadingPrimary,
    homeHeadingSecondary,
    ctaLabel,
    ctaMeta
  ]);
  const previewMessages = useMemo(() => {
    const scenarios = {
      lead: [
        {
          sender: "bot" as const,
          text: welcomeTitle || "Hi! Want help choosing a plan?"
        },
        {
          sender: "user" as const,
          text: "We're evaluating pricing for a 10-person team."
        },
        {
          sender: "bot" as const,
          text: "Great. I can share pricing or connect you with sales."
        }
      ],
      support: [
        {
          sender: "bot" as const,
          text: welcomeTitle || "Hi! I can help with setup and troubleshooting."
        },
        {
          sender: "user" as const,
          text: "Our webhook isn't firing after install."
        },
        {
          sender: "bot" as const,
          text: "Thanks. I can guide you or connect support."
        }
      ],
      handoff: [
        {
          sender: "bot" as const,
          text: welcomeTitle || "I can connect you with a specialist."
        },
        {
          sender: "user" as const,
          text: "Please connect me to sales."
        },
        {
          sender: "bot" as const,
          text: "Done. A teammate will join shortly."
        }
      ]
    };

    return scenarios[previewScenario] || scenarios.lead;
  }, [welcomeTitle, previewScenario]);

  const helpArticles = [
    { title: "Set up your widget in 2 minutes", excerpt: "Install, verify domain, and publish." },
    { title: "Route conversations to AI or humans", excerpt: "Choose Human-Only, AI-first, or hybrid." },
    { title: "Book demo flow best practices", excerpt: "Trigger demo CTA only on high-intent pages." }
  ];
  const previewThreads = [
    {
      name: `Chat with ${teamName.split(" ")[0] || "Support"}`,
      preview: "Hi there! Need help choosing a plan?",
      time: "2d"
    }
  ];
  const previewTeamAvatars = useMemo(() => {
    const configured = (widget.teamMembers || [])
      .map((member) => member.avatar?.trim())
      .filter((avatar): avatar is string => Boolean(avatar))
      .slice(0, 3);

    if (configured.length > 0) {
      return configured;
    }

    return [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&h=120&fit=crop&crop=face",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face",
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=120&h=120&fit=crop&crop=face"
    ];
  }, [widget.teamMembers]);

  const previewBody = (
    <div className="widget-preview-shell">
      <div
        id="adealo-widget-container"
        className={`adealo-widget-vars preview-v2-theme-${theme}`}
        style={previewVars}
      >
        <div
          className={`adealo-widget preview-v2-widget ${isOpen ? "visible" : ""}`}
          style={{
            position: "absolute",
            bottom: "calc(var(--launcher-size, 48px) + 10px)",
            right: "0"
          }}
        >
          {activePreviewMode !== "visitor" ? (
            <div className={`chat-header ${activePreviewMode === "help" || activePreviewMode === "messages" ? "preview-v2-help-header" : "preview-v2-conversation-header"}`}>
              <div className={`chat-header-content ${activePreviewMode === "help" || activePreviewMode === "messages" ? "preview-v2-help-header-content" : ""}`}>
                <button
                  type="button"
                  className="chat-header-close preview-v2-back-button"
                  aria-label="Back to home"
                  onClick={() => setActivePreviewMode("visitor")}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
                {activePreviewMode === "help" || activePreviewMode === "messages" ? (
                  <div className="preview-v2-help-header-title">{activePreviewMode === "messages" ? "Messages" : "Help"}</div>
                ) : (
                  <>
                    <div className={`chat-header-avatar ${activeLogo && !headerLogoFailed ? "has-image" : ""}`}>
                      {activeLogo && !headerLogoFailed ? (
                        <img src={activeLogo} alt="" onError={() => setHeaderLogoFailed(true)} />
                      ) : (
                        <span>{teamName.trim().charAt(0).toUpperCase() || "A"}</span>
                      )}
                    </div>
                    <div className="chat-info">
                      <div className="chat-header-name">{teamName}</div>
                      <div className="chat-header-subtitle">{subtitle}</div>
                    </div>
                  </>
                )}
              </div>
              <div className="chat-header-right">
                <button
                  type="button"
                  className="chat-header-close preview-v2-x-button"
                  aria-label="Close widget"
                  onClick={() => setIsOpen(false)}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          ) : null}

          {activePreviewMode === "visitor" && (
            <div
              ref={homeContentRef}
              className={`content-area preview-v2-view-panel preview-v2-home preview-v2-home-${homeStyle} ${
                homeCanScroll ? "preview-v2-home-scrollable" : "preview-v2-home-no-scroll"
              }`}
            >
              <div className="preview-v2-hero">
                <div className="preview-v2-home-top">
                  <div className="preview-v2-home-brand">
                    {homeLogo && !homeLogoFailed ? (
                      <div className="preview-v2-logo-badge has-image" aria-label="Brand logo">
                        <img
                          src={homeLogo}
                          alt=""
                          className="preview-v2-logo-badge-image"
                          onError={() => setHomeLogoFailed(true)}
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="preview-v2-top-actions">
                    <div className="preview-v2-team-avatars" aria-hidden="true">
                      {previewTeamAvatars.map((avatarUrl, idx) => (
                        <img key={avatarUrl} src={avatarUrl} alt="" className="preview-v2-team-avatar" loading={idx === 0 ? "eager" : "lazy"} />
                      ))}
                    </div>
                    <button
                      type="button"
                      className="preview-v2-close"
                      aria-label="Close widget"
                      onClick={() => setIsOpen(false)}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M18 6L6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
                <h3 className="preview-v2-title">
                  <span>{homeHeadingPrimary}</span>
                  <span className="preview-v2-title-soft">{homeHeadingSecondary}</span>
                </h3>
              </div>
              <div className="preview-v2-body">
                <button type="button" className="preview-v2-message-card" onClick={() => setActivePreviewMode("conversation")}>
                  <div className="preview-v2-message-content">
                    <span className="preview-v2-message-title">{ctaLabel}</span>
                    <span className="preview-v2-message-meta">{ctaMeta}</span>
                  </div>
                  <span className="preview-v2-card-chevron" aria-hidden="true">›</span>
                </button>
                {showDemo ? (
                  <div className="preview-v2-demo-card">
                    <div className="preview-v2-demo-title">Schedule a meeting with us</div>
                    <button
                      type="button"
                      className="preview-v2-demo-button"
                      style={
                        isDarkTheme
                          ? {
                              background: "rgba(32, 36, 46, 0.92)",
                              color: "rgba(248, 250, 252, 0.96)",
                              border: "1px solid rgba(148, 163, 184, 0.22)"
                            }
                          : { background: widget.design.primaryColor || "#4588F3", color: primaryTextColor }
                      }
                    >
                      Find a time
                    </button>
                  </div>
                ) : null}
                {showHelp ? (
                  <div className="preview-v2-help-card">
                    <button type="button" className="preview-v2-help-search-row" onClick={() => setActivePreviewMode("help")}>
                      <span>Search for help</span>
                      <span className="preview-v2-help-search-icon" aria-hidden="true">⌕</span>
                    </button>
                    <div className="preview-v2-help-links">
                      {helpArticles.slice(0, 2).map((article) => (
                        <button
                          key={article.title}
                          type="button"
                          className="preview-v2-help-link"
                          onClick={() => setActivePreviewMode("help")}
                        >
                          <span>{article.title}</span>
                          <span className="preview-v2-card-chevron" aria-hidden="true">›</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {activePreviewMode === "conversation" && (
            <div className="content-area preview-v2-view-panel">
              <div className="messages-container">
                {previewMessages.map((message, index) =>
                  message.sender === "bot" ? (
                    <div className="message-wrapper-bot preview-message-bot" key={`bot-${index}`}>
                      <div className="message-timestamp">AI Agent - Just now</div>
                      <div className="message-bubble-bot">{message.text}</div>
                    </div>
                  ) : (
                    <div className="preview-message-user" key={`user-${index}`}>
                      <div className="message-bubble-user">{message.text}</div>
                      <div className="message-timestamp">Just now</div>
                    </div>
                  )
                )}
              </div>
              <div className="chat-input-container preview-v2-composer">
                <textarea
                  className="chat-input"
                  placeholder={inputPlaceholder}
                  value={previewDraft}
                  onChange={(event) => setPreviewDraft(event.target.value)}
                />
                <div className="preview-v2-composer-actions" aria-hidden="true">
                  <button type="button" className="chat-emoji-button" tabIndex={-1} aria-label="Add emoji">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M8.5 14.5C9.2 15.4 10.4 16 12 16c1.6 0 2.8-.6 3.5-1.5" />
                      <circle cx="9" cy="10" r="1" />
                      <circle cx="15" cy="10" r="1" />
                    </svg>
                  </button>
                  {!previewDraft.trim() ? (
                    <button type="button" className="chat-attach-button" tabIndex={-1} aria-label="Attach file">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                        <path d="M21.4 11.1L12 20.5a6 6 0 0 1-8.5-8.5l9.4-9.4a4 4 0 1 1 5.7 5.7L9.9 17.1a2 2 0 0 1-2.8-2.8l8-8" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="chat-send-button active preview-v2-send-button"
                      aria-label="Send message"
                      onClick={() => setPreviewDraft("")}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <path d="M12 5v14" />
                        <path d="M6.5 10.5L12 5l5.5 5.5" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activePreviewMode === "messages" && (
            <div className="content-area preview-v2-view-panel preview-v2-messages">
              <div className="preview-v2-messages-list">
                {previewThreads.map((thread) => (
                  <button
                    key={thread.name}
                    type="button"
                    className="preview-v2-message-thread"
                    onClick={() => setActivePreviewMode("conversation")}
                  >
                    <div className="preview-v2-message-thread-avatar" aria-hidden="true" />
                    <div className="preview-v2-message-thread-main">
                      <div className="preview-v2-message-thread-top">
                        <span className="preview-v2-message-thread-name">{thread.name}</span>
                        <span className="preview-v2-message-thread-time">{thread.time}</span>
                      </div>
                      <span className="preview-v2-message-thread-preview">{thread.preview}</span>
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="preview-v2-primary preview-v2-messages-cta"
                onClick={() => setActivePreviewMode("conversation")}
              >
                {startConversationLabel}
              </button>
            </div>
          )}

          {activePreviewMode === "help" && (
            <div className="content-area preview-v2-view-panel preview-v2-help">
              <input
                className="preview-v2-help-search"
                placeholder="Search help articles"
                value=""
                readOnly
              />
              <div className="preview-v2-help-list">
                {helpArticles.map((article) => (
                  <button key={article.title} type="button" className="preview-v2-help-item">
                    <span className="preview-v2-help-title">{article.title}</span>
                    <span className="preview-v2-help-excerpt">{article.excerpt}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="preview-v2-secondary"
                onClick={() => setActivePreviewMode("conversation")}
              >
                Back to chat
              </button>
            </div>
          )}

          {showFooterNav ? (
            <div className={`preview-v2-footer-nav ${showHelp ? "" : "help-disabled"}`}>
              <button
                type="button"
                className={`preview-v2-footer-item ${activePreviewMode === "visitor" ? "active" : ""}`}
                onClick={() => setActivePreviewMode("visitor")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M3 10.5L12 3l9 7.5" />
                  <path d="M5.5 9.5V20a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V9.5" />
                </svg>
                <span>Home</span>
              </button>
              <button
                type="button"
                className={`preview-v2-footer-item ${activePreviewMode === "messages" ? "active" : ""}`}
                onClick={() => setActivePreviewMode("messages")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span>Messages</span>
              </button>
              {showHelp ? (
                <button
                  type="button"
                  className={`preview-v2-footer-item ${activePreviewMode === "help" ? "active" : ""}`}
                  onClick={() => setActivePreviewMode("help")}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                    <path d="M12 20h.01" />
                    <path d="M9 9a3 3 0 1 1 6 1c0 2-3 2-3 4" />
                    <circle cx="12" cy="12" r="9" />
                  </svg>
                  <span>Help</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div
          className={`adealo-widget-button ${
            widget.design.launcher?.shape === "rounded-square" ? "square" : ""
          }`}
          role="button"
          aria-label={isOpen ? "Close chat" : "Open chat"}
          onClick={() => setIsOpen((current) => !current)}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="launcher-icon chat-icon"
            style={{ display: isOpen ? "none" : "block" }}
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="launcher-icon chevron-icon"
            style={{ display: isOpen ? "block" : "none" }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
          <span className="unread-badge" style={{ display: "none" }}>
            0
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <Card
      variant="flat"
      className={`relative h-full w-full overflow-hidden p-0 gap-0 ${
        className || ""
      }`}
    >
      <CardContent className="relative h-full p-0">
        <div ref={hostRef} className="h-full w-full" />
        {shadowRoot ? createPortal(previewBody, shadowRoot) : null}
      </CardContent>
    </Card>
  );
}
