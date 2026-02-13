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

export function FullWidgetPreview({
  widget,
  className,
  previewState = "expanded",
  theme = "light",
  previewScenario = "lead"
}: FullWidgetPreviewProps): React.ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const [shadowRoot, setShadowRoot] = useState<ShadowRoot | null>(null);
  const [isOpen, setIsOpen] = useState(previewState !== "initial");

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

  const previewVars = useMemo(() => {
    const design = widget.design;
    const primary = design.primaryColor || "#4361EE";
    const primaryDark = design.hoverColor || design.secondaryColor || "#3A56D4";
    const secondary = design.secondaryColor || "#FFFFFF";
    const background = design.backgroundColor || "#FFFFFF";
    const textPrimary = design.textColor || "#1A1A2E";
    const textSecondary = "#6B7280";
    const textLight = "#FFFFFF";
    const borderRadius = clamp(Number(design.borderRadius ?? 24), 8, 28);
    const launcherSize = design.launcher?.size ?? 48;
    const isDark = theme === "dark";

    const chatHeader = isDark ? "#0F172A" : "#FFFFFF";
    const inputBar = isDark ? "#0B1220" : "#FFFFFF";
    const bubbleBot = isDark ? "#1F2937" : "#F3F4F6";
    const bubbleBorder = isDark ? "rgba(148,163,184,0.2)" : "rgba(15, 23, 42, 0.08)";
    const widgetBorder = bubbleBorder;

    return {
      "--primary": primary,
      "--primary-dark": primaryDark,
      "--accent": secondary,
      "--background": background,
      "--background-dark": "#0A0E17",
      "--bubble-user": primary,
      "--bubble-bot": bubbleBot,
      "--bubble-bot-dark": bubbleBot,
      "--bubble-border": bubbleBorder,
      "--text-primary": textPrimary,
      "--text-secondary": textSecondary,
      "--text-light": textLight,
      "--border": "#E5E7EB",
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
      "--radius-lg": `${borderRadius}px`,
      "--radius-md": `${Math.max(10, Math.round(borderRadius * 0.7))}px`,
      "--radius-sm": `${Math.max(6, Math.round(borderRadius * 0.45))}px`,
      "--primary-rgb": toRgbString(primary, "67, 97, 238"),
      "--primary-dark-rgb": toRgbString(primaryDark, "58, 86, 212"),
      "--accent-rgb": toRgbString(secondary, "255, 107, 107"),
      "--text-primary-rgb": toRgbString(textPrimary, "26, 26, 46"),
      "--text-light-rgb": toRgbString(textLight, "255, 255, 255"),
      "--text-secondary-rgb": toRgbString(textSecondary, "107, 114, 128"),
      "--border-rgb": "229, 231, 235",
      "--background-rgb": toRgbString(background, "255, 255, 255"),
      "--bubble-user-rgb": toRgbString(primary, "67, 97, 238"),
      "--bubble-bot-rgb": toRgbString(bubbleBot, "243, 244, 246")
    } as React.CSSProperties;
  }, [theme, widget.design]);

  const teamName =
    widget.chatConfig?.teamName ||
    widget.content.hostName ||
    widget.content.title ||
    "AI Assistant";
  const subtitle =
    widget.chatConfig?.responseTime ||
    widget.content.hostTitle ||
    widget.content.description ||
    "Support";
  const defaultBotMessage =
    widget.content.welcomeMessage ||
    widget.chatConfig?.aiWelcomeMessage ||
    "Hi there! How can we help you today?";
  const inputPlaceholder =
    widget.chatConfig?.inputPlaceholder || "Type your message...";

  const previewMessages = useMemo(() => {
    const scenarios = {
      lead: [
        {
          sender: "bot" as const,
          text: defaultBotMessage || "Hi! Want help choosing a plan?"
        },
        {
          sender: "user" as const,
          text: "We’re evaluating pricing for a 10‑person team."
        },
        {
          sender: "bot" as const,
          text: "Great — I can share pricing or connect you with sales. Which do you prefer?"
        }
      ],
      support: [
        {
          sender: "bot" as const,
          text: defaultBotMessage || "Hi! I can help with setup and troubleshooting."
        },
        {
          sender: "user" as const,
          text: "Our webhook isn’t firing after install."
        },
        {
          sender: "bot" as const,
          text: "Thanks — which platform are you using? I can guide you or loop in support."
        }
      ],
      handoff: [
        {
          sender: "bot" as const,
          text: defaultBotMessage || "I can connect you with a human specialist."
        },
        {
          sender: "user" as const,
          text: "Yes, please connect me to sales."
        },
        {
          sender: "bot" as const,
          text: "Got it — a teammate will join shortly. Can I grab your email?"
        }
      ]
    };

    return scenarios[previewScenario] || scenarios.lead;
  }, [defaultBotMessage, previewScenario]);

  const previewBody = (
    <div className="widget-preview-shell">
      <div
        id="adealo-widget-container"
        className="adealo-widget-vars"
        style={previewVars}
      >
        <div
          className={`adealo-widget ${isOpen ? "visible" : ""}`}
          style={{
            display: isOpen ? "flex" : "none",
            position: "absolute",
            bottom: "calc(var(--launcher-size, 48px) + 10px)",
            right: "0"
          }}
        >
          <div className="chat-header">
            <div className="chat-header-content">
              <div className="chat-header-avatar">
                {widget.content.hostPhoto ? (
                  <img src={widget.content.hostPhoto} alt={teamName} />
                ) : (
                  <span>{teamName.trim().charAt(0).toUpperCase() || "A"}</span>
                )}
              </div>
              <div className="chat-info">
                <div className="chat-header-name">{teamName}</div>
                <div className="chat-header-subtitle">{subtitle}</div>
              </div>
            </div>
            <div className="chat-header-right">
              <button
                type="button"
                className="chat-header-close"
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

          <div className="content-area">
            <div className="messages-container">
              <div className="preview-banner">Preview mode</div>
              {previewMessages.map((message, index) =>
                message.sender === "bot" ? (
                  <div className="message-wrapper-bot preview-message-bot" key={`bot-${index}`}>
                    <div className="message-timestamp">AI Agent · Just now</div>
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
            <div className="chat-input-container">
              <button
                type="button"
                className="chat-emoji-button"
                aria-label="Emoji"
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
                  <circle cx="12" cy="12" r="10" />
                  <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                  <path d="M9 9h.01" />
                  <path d="M15 9h.01" />
                </svg>
              </button>
              <textarea
                className="chat-input"
                placeholder={inputPlaceholder}
                value=""
                readOnly
              />
              <button
                type="button"
                className="chat-send-button active"
                aria-label="Send"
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
                  <path d="M22 2L11 13" />
                  <path d="M22 2L15 22L11 13L2 9L22 2Z" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div
          className={`adealo-widget-button ${
            widget.design.launcher?.shape === "rounded-square" ? "square" : ""
          }`}
          role="button"
          aria-label={isOpen ? "Close chat" : "Open chat"}
          onClick={() => setIsOpen(current => !current)}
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
            <polyline points="18 15 12 9 6 15" />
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
      className={`relative h-full w-full overflow-hidden rounded-2xl border border-muted/60 bg-card py-0 gap-0 ${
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
