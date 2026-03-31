import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface AdealoLogoProps {
  className?: string;
  useIcon?: boolean;
}

const ICON_LIGHT_SRC = "/adealo_logo.svg";
const ICON_DARK_SRC = "/White_logo_minimized.svg";

export function AdealoLogo({ className, useIcon = false }: AdealoLogoProps) {
  const [isDarkMode, setIsDarkMode] = useState(false);
  
  // Detect dark mode & keep text styled correctly
  useEffect(() => {
    const checkDark = () => document.documentElement.classList.contains('dark');
    setIsDarkMode(checkDark());
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class') {
          setIsDarkMode(checkDark());
        }
      });
    });
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  const textColor = isDarkMode ? "#ffffff" : "#111111";
  const logoSrc = isDarkMode ? ICON_DARK_SRC : ICON_LIGHT_SRC;

  return (
    <div 
      className={cn("flex items-center adealo-logo-wrapper", className)}
      style={{ pointerEvents: "auto" }}
    >
      <img
        src={logoSrc}
        alt="Adealo"
        className="adealo-logo-image"
        style={{
          width: useIcon ? 32 : 36,
          height: useIcon ? 32 : 36,
          display: "block",
          objectFit: "contain",
          filter: "none"
        }}
      />
      {!useIcon && (
        <span 
          className="adealo-logo-text"
          style={{ 
            color: textColor,
            fontWeight: 700,
            fontSize: 18,
            fontFamily: "'Mona Sans', 'Inter', system-ui, sans-serif",
            marginLeft: 10,
            letterSpacing: "-0.02em"
          }}
        >
          Adealo
        </span>
      )}
    </div>
  );
}
