import{r as i,j as n,a as B}from"./vendor-react-DyFI-VQY.js";import{C as R,d as L}from"./card-ES8AP-wz.js";const $=`/**
 * Base Styles
 * 
 * Global styles, resets, and variables for the chat widget.
 */

@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');

/* Fix for scrollbar issues */
#adealo-widget-container {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 9999;
  width: 400px;
  max-width: 90vw;
  height: 705px;
  max-height: 90vh;
  overflow: visible;
  box-sizing: border-box;
}
/* Hide scrollbars but allow scrolling */
.content-area::-webkit-scrollbar,
.messages-container::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.content-area::-webkit-scrollbar-thumb,
.messages-container::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.1);
  border-radius: 10px;
}

.content-area::-webkit-scrollbar-track,
.messages-container::-webkit-scrollbar-track {
  background: transparent;
}

/* Firefox scrollbar */
.content-area,
.messages-container {
  scrollbar-width: thin;
  scrollbar-color: rgba(0, 0, 0, 0.1) transparent;
}

.adealo-widget-vars {
  /* Base colors */
  --primary: #4361EE;
  --primary-dark: #3A56D4;
  --accent: #FF6B6B;
  --error: #EF4444;
  --success: #0AC5B3;
  --warning: #FFC145;
  --info: #4361EE;
  --background: #1a2335;
  --background-dark: #0A0E17;
  --bubble-user: #4361EE;
  --bubble-bot: #333a4a;
  --text-primary: #1A1A2E;
  --text-light: #FFFFFF;
  --text-secondary: #6B7280;
  --border: #E5E7EB;
  --border-dark: #374151;
  
  /* Border radius */
  --radius-sm: 8px;
  --radius-md: 16px;
  --radius-lg: 24px;
  
  /* Shadows */
  --shadow-sm: 0 1px 2px rgba(0,0,0,0.03), 0 1px 1px rgba(0,0,0,0.02);
  --shadow-md: 0 4px 12px -2px rgba(0,0,0,0.06), 0 2px 6px -2px rgba(0,0,0,0.04);
  --shadow-lg: 0 12px 20px -4px rgba(0,0,0,0.08), 0 4px 8px -4px rgba(0,0,0,0.03);
  --shadow-xl: 0 20px 30px -8px rgba(0,0,0,0.10), 0 10px 15px -5px rgba(0,0,0,0.04);
  --shadow-focus: 0 0 0 2px rgba(255,255,255,1), 0 0 0 4px rgba(67,97,238,0.3);
  
  /* Font settings */
  --font-family: 'Inter', -apple-system, sans-serif;
  
  /* Widget positioning */
  --widget-position: bottom-right;
  
  /* Launcher settings */
  --launcher-size: 48px;
  --launcher-shape: circle;
  
  /* RGB values for opacity control */
  --primary-rgb: 67, 97, 238;
  --primary-dark-rgb: 58, 86, 212;
  --accent-rgb: 255, 107, 107;
  --error-rgb: 239, 68, 68;
  --success-rgb: 10, 197, 179;
  --text-primary-rgb: 26, 26, 46;
  --text-light-rgb: 255, 255, 255;
  --text-secondary-rgb: 107, 114, 128;
  --border-rgb: 229, 231, 235;
  --background-rgb: 26, 35, 53;
  --bubble-user-rgb: 67, 97, 238;
  --bubble-bot-rgb: 51, 58, 74;
  
  /* Secondary CTA background colors */
  --background-secondary-cta: rgba(26, 26, 46, 0.23);
  --background-secondary-cta-hover: rgba(26, 26, 46, 0.33);
  
  /* Transitions */
  --transition-fast: 0.15s ease;
  --transition-base: 0.25s ease;
  --transition-slow: 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  --transition-bounce: 0.5s cubic-bezier(0.19, 1.15, 0.22, 1);

  /* Dark mode */
  &.dark {
    --background: var(--background-dark);
    --text-primary: var(--text-light);
    --bubble-bot: #374151;
    --border: var(--border-dark);
  }
}

/* Reset styles */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

/* Focus styles */
button, a {
  outline: none;
}

button:focus-visible, a:focus-visible {
  box-shadow: var(--shadow-focus);
  border-radius: var(--radius-md);
}

/* Animations */
@keyframes slideIn {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes slideUpIn {
  from {
    opacity: 0;
    transform: scale(0.95) translateY(20px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes typing {
  0% {
    width: 0;
  }
  100% {
    width: 100%;
  }
}

@keyframes gradientShift {
  0% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0% 50%;
  }
}

@keyframes bounce {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fadeInLeft {
  from {
    opacity: 0;
    transform: translateX(-10px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes fadeInRight {
  from {
    opacity: 0;
    transform: translateX(10px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes scaleIn {
  from {
    opacity: 0;
    transform: scale(0.9);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes ripple {
  0% {
    transform: scale(0, 0);
    opacity: 0.5;
  }
  100% {
    transform: scale(20, 20);
    opacity: 0;
  }
}

@keyframes spin {
  0% {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  100% {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes blink {
  0%, 100% {
    opacity: 0.3;
  }
  50% {
    opacity: 1;
  }
}
`,U=`/**
 * UI Styles
 * 
 * Styles for the widget container, launcher, and general UI elements.
 */

/* Widget container */
.adealo-widget {
  display: flex;
  flex-direction: column;
  width: 400px;
  max-width: 90vw;
  height: min(calc(100vh - 120px), 665px);
  max-height: calc(100vh - 120px);
  opacity: 0;
  transform: scale(0.95);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl), 0 0 0 1px var(--widget-border);
  font-family: var(--font-family);
  position: relative;
  overflow: hidden;
  background: var(--background);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  box-sizing: border-box;
}

.adealo-widget.visible {
  opacity: 1;
  transform: scale(1) translateY(0);
  animation: slideUpIn 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}

@media (max-width: 450px) {
  .adealo-widget {
    width: 100vw;
    height: 100vh;
    border-radius: 0;
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    z-index: 999999 !important;
  }

  /* Hide launcher button when widget is in fullscreen mode */
  .adealo-widget-button {
    display: none;
  }

  /* Ensure fullscreen widget covers entire screen */
  .adealo-widget.fullscreen {
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    max-width: 100vw !important;
    max-height: 100vh !important;
    border-radius: 0 !important;
    z-index: 999999 !important;
  }

  /* Content area for fullscreen mode */
  .adealo-widget .content-area {
    height: 100vh !important;
    max-height: 100vh !important;
    padding: 0 !important;
  }
}

/* Spring Animation System */
@keyframes springIn {
  0% {
    opacity: 0;
    transform: translateY(20px) scale(0.95);
  }
  60% {
    opacity: 1;
    transform: translateY(-2px) scale(1.02);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.spring-enter {
  animation: springIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  opacity: 0;
  animation-fill-mode: forwards;
}

.stagger-1 { animation-delay: 0.1s; }
.stagger-2 { animation-delay: 0.2s; }
.stagger-3 { animation-delay: 0.3s; }
.stagger-4 { animation-delay: 0.4s; }

/* Interactive Elements */
.interactive-element {
  transition: all 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94);
}

.interactive-element:hover {
  transform: translateY(-2px) scale(1.02);
}

.interactive-element:active {
  transform: translateY(0) scale(0.98);
}



/* Team Members Display */
.team-members-display {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0;
  margin-top: 0;
  animation: fadeInUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
}

.team-avatars {
  display: flex;
  align-items: center;
  gap: -8px;
}

.team-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  margin-left: -8px;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  animation: fadeInUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.team-avatar:first-child {
  margin-left: 0;
}

.team-avatar:hover {
  transform: translateY(-2px) scale(1.1);
  z-index: 10;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}

.team-status-message {
  color: rgba(255, 255, 255, 0.9);
  font-size: 14px;
  font-weight: 500;
  text-align: center;
  margin: 0;
  letter-spacing: -0.01em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
}

/* Search Container */
.search-container {
  position: relative;
  margin-bottom: 24px;
}

.search-input {
  width: 100%;
  padding: 16px 20px 16px 50px;
  border: 1px solid rgba(var(--text-primary-rgb), 0.08);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.98);
  font-size: 16px;
  font-weight: 400;
  color: var(--text-primary);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.08);
  box-sizing: border-box;
}

.search-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08), 0 0 0 3px rgba(var(--primary-rgb), 0.1);
  background: rgba(255, 255, 255, 1);
}

.search-input::placeholder {
  color: var(--text-secondary);
  font-weight: 400;
}

.search-icon {
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-secondary);
  transition: color 0.2s ease;
  pointer-events: none;
}

.search-input:focus + .search-icon {
  color: var(--primary);
}

/* FAQ Container */
.faq-container {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.faq-item {
  background: rgba(255, 255, 255, 0.98);
  border: 1px solid rgba(var(--text-primary-rgb), 0.08);
  border-radius: 12px;
  overflow: hidden;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  animation: springIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  opacity: 0;
  animation-fill-mode: forwards;
}

.faq-item:hover {
  border-color: rgba(var(--primary-rgb), 0.15);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  transform: translateY(-1px);
}

.faq-question {
  width: 100%;
  padding: 16px 20px;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
  transition: all 0.2s ease;
}

.faq-question:hover {
  background: rgba(var(--primary-rgb), 0.04);
}

.faq-icon {
  font-size: 16px;
  flex-shrink: 0;
}

.faq-text {
  flex: 1;
  line-height: 1.4;
}

.faq-chevron {
  flex-shrink: 0;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  color: var(--text-secondary);
}

.faq-item.open .faq-chevron {
  transform: rotate(90deg);
  color: var(--primary);
}

.faq-answer {
  padding: 0 20px 16px 52px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
  max-height: 0;
  overflow: hidden;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  opacity: 0;
}

.faq-item.open .faq-answer {
  max-height: 200px;
  opacity: 1;
  padding-bottom: 20px;
}

/* Widget header */
.widget-header {
  padding: 0 16px;
  background: var(--chat-header) !important;
  color: var(--text-primary);
  font-weight: 600;
  font-size: 16px;
  display: flex;
  align-items: center;
  height: 64px;
  border-bottom: 1px solid var(--chat-header-border);
  position: relative;
  border-top-left-radius: var(--radius-lg) !important;
  border-top-right-radius: var(--radius-lg) !important;
  border-bottom-left-radius: 0px !important;
  border-bottom-right-radius: 0px !important;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0,0,0,0.08);
  z-index: 10;
}

/* Dedicated Chat Header */
.chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  min-height: 64px;
  background: var(--chat-header);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: var(--text-primary);
  border-bottom: 1px solid var(--chat-header-border);
  border-top-left-radius: var(--radius-lg);
  border-top-right-radius: var(--radius-lg);
  z-index: 10;
  position: relative;
}

.chat-header-back,
.chat-header-menu-button,
.chat-header-close {
  border: none;
  color: var(--text-primary);
  width: 36px;
  height: 36px;
  border-radius: 8px; /* Adjust this value for more or less roundedness */
  cursor: pointer;
  transition: all 0.2s;
  min-width: 18px;
  min-height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
}

.chat-header-back:hover,
.chat-header-menu-button:hover,
.chat-header-close:hover {
  background: rgba(var(--primary-rgb), 0.08);
  color: #868b95;
}

.chat-header-controls-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.chat-header-menu-options {
  position: absolute;
  top: 72px;
  right: 16px;
  background: var(--background);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: fadeIn 0.2s;
  z-index: 100;
  min-width: 180px;
  width: auto;
  height: auto;
  border: 1px solid var(--border);
  opacity: 0;
  visibility: hidden;
  transform: translateY(-10px);
  transition: opacity 0.2s ease, visibility 0.2s ease, transform 0.2s ease;
}

.chat-header-menu-options.visible {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}

.chat-header-menu-options button {
  background: none;
  border: none;
  color: var(--text-primary);
  padding: 8px 16px;
  text-align: left;
  cursor: pointer;
  transition: background 0.2s;
  border-radius: var(--radius-sm);
  white-space: nowrap;
  font-size: 14px;
  min-height: 36px;
  width: 100%;
  display: block;
}

.chat-header-menu-options button:hover {
  background: var(--bubble-bot);
}

/* Keep the old styles for backward compatibility */
.widget-header.is-chat-mode {
  background: var(--chat-header) !important;
  color: var(--text-primary);
  border-bottom: 1px solid var(--chat-header-border);
  box-shadow: none;
}

.widget-header.is-chat-mode::before {
  display: none;
}

.widget-header.is-chat-mode .widget-header-back,
.widget-header.is-chat-mode .widget-header-close,
.widget-header.is-chat-mode .menu-button {
  background: transparent;
  color: var(--text-primary);
}

.widget-header.is-chat-mode .widget-header-back:hover,
.widget-header.is-chat-mode .widget-header-close:hover,
.widget-header.is-chat-mode .menu-button:hover {
  background: rgba(var(--primary-rgb), 0.08);
  color: var(--primary);
}

/* Chat header content wrapper */
.chat-header-content {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex: 1;
  gap: 12px;
  min-width: 0;
  padding-left: 32px;
}

.chat-header-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--primary);
  color: var(--text-light);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 18px;
  flex-shrink: 0;
  text-transform: uppercase;
}

.chat-header-avatar img {
  width: 100%;
  height: 100%;
  border-radius: 12px;
  object-fit: cover;
  display: block;
}

/* Chat header profile pictures */
.chat-header-profiles {
  display: flex;
  align-items: center;
}

.chat-header-profiles img {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  object-fit: cover;
  border: none;
  background: transparent;
  box-shadow: 0 2px 8px rgba(0,0,0,0.08);
  margin-right: 4px;
  position: relative;
}

.chat-header-profiles img::after {
  content: '';
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #22c55e; /* Green online indicator */
  border: 3px solid var(--text-light);
  box-shadow: 0 2px 4px rgba(0,0,0,0.3);
  z-index: 20;
}

.chat-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chat-header-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chat-header-subtitle {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chat-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-light);
  line-height: 1.1em;
  overflow: hidden;
  display: flex;
  gap: 8px;
  max-height: 2.3em;
}

/* Chat header response time */
.chat-header-response {
  color: var(--text-secondary);
  padding-right: 4px;
  font-size: 14px;
  overflow: hidden;
  font-weight: 400;
  display: flex;
  align-items: center;
  gap: 4px;
}

.chat-header-response svg {
  width: 14px;
  height: 14px;
}

/* New Chat Header Sections */
.chat-header-left {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.chat-header-center {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-width: 0; /* Allow text truncation */
  margin-left: 24px;

}

.chat-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* Company Logo Styles */
.chat-header-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  margin-left: 24px;
}

.company-logo {
  width: 32px;
  height: 32px;
  object-fit: contain;
  border-radius: 4px;
  background: transparent;
}

.logo-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: var(--border);
  border-radius: 4px;
  color: var(--text-secondary);
}

.logo-fallback svg {
  width: 20px;
  height: 20px;
}

/* Add decorative blob to header */
.widget-header::before {
  content: '';
  position: absolute;
  top: -60px;
  right: -60px;
  width: 180px;
  height: 180px;
  background: radial-gradient(circle at center, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 70%);
  border-radius: 50%;
  opacity: 0.6;
  z-index: 0;
  pointer-events: none;
}

.header-blob {
  position: absolute;
  top: -38px;
  right: -46px;
  width: 160px;
  height: 134px;
  border-bottom: 1px solid #ccc;
  background: radial-gradient(circle at 60% 38%, var(--primary-dark) 65%, transparent 100%);
  opacity: 0.16;
  filter: blur(1px);
  z-index: 0;
  pointer-events: none;
}

.header-gradient-wrapper h2 {
  color: var(--text-light);
  font-size: 20px;
  font-weight: 600;
  margin: 0;
  position: relative;
  z-index: 1;
}

/* Header buttons */
.widget-header-close,
.end-chat-button,
.menu-button,
.widget-header-back {
  background: rgba(255,255,255,0.1);
  border: none;
  color: var(--text-light);
  width: 36px;
  height: 36px;
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.2s;
  min-width: 44px;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.widget-header-close:hover,
.end-chat-button:hover,
.menu-button:hover,
.widget-header-back:hover {
  background: rgba(255,255,255,0.08);
  color: var(--accent);
}

.widget-header-back {
  margin-right: 8px;
}

.end-chat-button {
  display: none;
  background: var(--error);
}


/* Content area */
.content-area {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--background) !important;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 0;
  max-width: 100%;
  box-sizing: border-box;
  width: 100%;
}

/* Launcher button */
.adealo-widget-button {
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 12px rgba(var(--primary-rgb), 0.25), 0 0 0 2px rgba(var(--primary-rgb), 0.05);
  position: relative;
  cursor: pointer;
  width: var(--launcher-size, 56px);
  height: var(--launcher-size, 56px);
  border-radius: 50%;
  background: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-light);
  z-index: 9997;
}

/* Square launcher shape */
.adealo-widget-button.square {
  border-radius: 12px;
}

.adealo-widget-button:hover {
  box-shadow: 0 8px 24px rgba(var(--primary-rgb), 0.35), 0 0 0 2px rgba(var(--primary-rgb), 0.1);
}

.adealo-widget-button:active {
  transition: all 0.1s;
}

/* Unread badge */
.unread-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 28px;
  height: 28px;
  min-width: 28px;
  background: #FF6B6B;
  border-radius: 50%;
  color: var(--text-light);
  font-size: 14px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: pulse 1.5s infinite;
  box-shadow: 0 4px 12px rgba(0,0,0,0.4);
  border: 2px solid white;
  transform: scale(0);
  transition: transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  z-index: 10;
}

.unread-badge[style*="flex"] {
  transform: scale(1);
}

/* Floating bubbles container */
.adealo-floating-bubbles {
  position: fixed;
  bottom: calc(var(--launcher-size, 56px) + 40px);
  right: 20px;
  z-index: 9998;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: flex-end;
}

/* Greeting bubble styles moved to premium-greeting.css */

/* Offline banner */
.offline-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--error);
  color: var(--text-light);
  padding: 10px 16px;
  border-radius: var(--radius-sm);
  margin: 8px;
  box-shadow: var(--shadow-md);
  font-size: 14px;
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity 0.3s, transform 0.3s;
  z-index: 100;
  position: absolute;
  top: 64px;
  left: 0;
  right: 0;
}

.offline-banner.visible {
  opacity: 1;
  transform: translateY(0);
}

.offline-banner.hiding {
  opacity: 0;
  transform: translateY(-10px);
}

.offline-banner svg {
  flex-shrink: 0;
}

/* Confirmation overlay */
.confirm-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.confirm-buttons {
  display: flex;
  gap: 12px;
  justify-content: center;
  margin-top: 16px;
}

/* Error message */
.error-message {
  background: var(--error);
  color: var(--text-light);
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  text-align: center;
  animation: fadeIn 0.2s;
  margin: 8px;
}









/* Pulse animation */
@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0.4);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(var(--accent-rgb), 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0);
  }
}

/* Fade animations */
@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fadeInLeft {
  from {
    opacity: 0;
    transform: translateX(-20px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes slideUpIn {
  from {
    opacity: 0;
    transform: translateY(20px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* Form Container Styles */
.form-container {
  max-height: 400px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: rgba(0,0,0,0.2) transparent;
}

.form-container::-webkit-scrollbar {
  width: 6px;
}

.form-container::-webkit-scrollbar-track {
  background: transparent;
}

.form-container::-webkit-scrollbar-thumb {
  background: rgba(0,0,0,0.2);
  border-radius: 3px;
}

.form-container::-webkit-scrollbar-thumb:hover {
  background: rgba(0,0,0,0.3);
}

.form-group {
  margin-bottom: 15px;
}

.form-label {
  display: block;
  margin-bottom: 5px;
  font-weight: 500;
  color: var(--text-primary);
  font-size: 14px;
}

.form-input {
  width: 100%;
  padding: 12px;
  border: 1px solid #e1e5e9;
  border-radius: 8px;
  font-size: 14px;
  color: var(--text-primary);
  background: white;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  box-sizing: border-box;
}

.form-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(var(--primary-rgb), 0.1);
}

.form-input::placeholder {
  color: var(--text-secondary);
}

.submit-button {
  width: 100%;
  padding: 12px 24px;
  background: var(--primary);
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.submit-button:hover:not(:disabled) {
  background: var(--primary-dark);
  transform: translateY(-1px);
}

.submit-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

/* Mobile optimizations */
@media (max-width: 768px) {
  .team-avatar {
    width: 36px;
    height: 36px;
  }

  .search-input {
    font-size: 16px; /* Prevent zoom on iOS */
  }

  .form-container {
    max-height: 300px; /* Smaller on mobile */
  }
}
`,W=`/**
 * Chat Styles
 * 
 * Styles for chat messages, bubbles, input area, and related components.
 */

/* Messages container */
.messages-container {
  flex: 1;
  padding: 16px;
  overflow-y: auto;
  overflow-x: hidden; /* Prevent horizontal scrollbar */
  display: flex;
  flex-direction: column;
  gap: 12px;
  scroll-behavior: smooth;
  width: 100%; /* Ensure container takes full width */
  box-sizing: border-box; /* Include padding in width calculation */
  max-width: 100%; /* Prevent content from overflowing */
}

/* Ensure message bubbles don't overflow */
.messages-container > div {
  max-width: 100%;
  box-sizing: border-box;
}

/* Message bubbles */
.message-bubble-user {
  background: var(--bubble-user);
  color: var(--text-light);
  border-radius: 18px 18px 4px 18px;
  padding: 14px 18px;
  max-width: 80%;
  box-shadow: var(--shadow-sm), 0 0 0 1px rgba(var(--bubble-user-rgb), 0.12);
  position: relative;
  animation: fadeInRight 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  transform-origin: bottom right;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  font-weight: 450;
  letter-spacing: -0.01em;
  line-height: 1.5;
  font-size: 15px;
}

.message-bubble-user:hover {
  transform: translateY(-1px);
}

.message-bubble-bot {
  background: var(--bubble-bot-dark);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: var(--text-primary);
  border-radius: 4px 18px 18px 18px;
  padding: 14px 18px;
  max-width: 80%;
  position: relative;
  animation: fadeInLeft 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  transform-origin: top left;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--bubble-border);
  font-weight: 450;
  letter-spacing: -0.01em;
  line-height: 1.5;
  margin-left: 0;
  border-top-left-radius: 4px;
  font-size: 15px;
}

.message-bubble-bot:hover {
  transform: translateY(-1px);
}

/* Inline Agent Identity */
.agent-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px 4px;
  font-size: 14px;
  color: rgba(255,255,255,0.7);
  opacity: 0.9;
}

.agent-identity .status-dot {
  width: 8px;
  height: 8px;
  background: #00FF00;
  border-radius: 50%;
  box-shadow: 0 0 8px rgba(0,255,0,0.4);
}

.agent-identity strong {
  color: white;
  font-weight: 600;
}

/* AI Avatar Integration */
.message-wrapper-bot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 0;
  max-width: 100%;
  margin-bottom: 4px;
  position: relative;
}

.message-wrapper-bot .bot-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--primary);
  background-size: cover;
  flex-shrink: 0;
  backdrop-filter: blur(4px);
}

.bot-message-header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 4px;
}

.bot-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
}

.message-bubble-user.failed {
  border: 1px solid var(--error);
  cursor: pointer;
}

/* Message timestamp and status */
.message-timestamp {
  font-size: 12px;
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  opacity: 0;
  transition: opacity 0.2s ease;
  gap: 4px;
}

/* Position timestamp next to bot name for bot messages */
.message-wrapper-bot .message-timestamp {
  position: static;
  margin-top: 0;
  margin-bottom: 4px;
  opacity: 0;
  transition: opacity 0.2s ease;
  align-self: flex-start;
  justify-content: flex-start;
}

/* Show timestamp on hover - different behavior for bot vs user messages */
.messages-container > div:hover .message-timestamp {
  opacity: 1;
}

/* Override for bot messages to show timestamp next to name on hover */
.message-wrapper-bot:hover .message-timestamp {
  opacity: 1;
}

.message-read-status {
  display: inline-block;
  margin-left: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.timestamp-text {
  opacity: 0.7;
}

.message-read-status.delivered {
  color: var(--primary);
}

.message-read-status.read {
  color: var(--success);
}

.message-read-status.sending {
  color: var(--text-secondary);
}

.message-read-status.error {
  color: var(--error);
  cursor: pointer;
}

/* System message (subtle, non-intrusive) */
.system-message {
  text-align: center;
  padding: 12px 16px;
  margin: 8px 0;
  font-size: 14px;
  color: var(--text-secondary);
  font-weight: 500;
  background: rgba(var(--primary-rgb), 0.08);
  border-radius: 16px;
  border: 1px solid rgba(var(--primary-rgb), 0.15);
  animation: fadeIn 0.4s ease-out;
  max-width: 280px;
  margin-left: auto;
  margin-right: auto;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

/* Message date header */
.message-date-header {
  text-align: center;
  padding: 8px 0;
  margin: 12px 0;
  font-size: 12px;
  color: var(--text-secondary);
  position: relative;
}

.message-date-header::before,
.message-date-header::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 45%;
  height: 1px;
  background: var(--border);
}

.message-date-header::before {
  left: 0;
}

.message-date-header::after {
  right: 0;
}


.typing-indicator {
  display: flex;
  gap: 4px;
  padding: 12px 16px;
  animation: fadeIn 0.2s ease-out;
}

.typing-bubble-glass {
  background: var(--bubble-bot);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border-radius: 18px;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  gap: 4px;
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--bubble-border);
}

.typing-dot {
  width: 7px; /* Slightly bigger as requested */
  height: 7px;
  background: #94a3b8; /* Subtle gray instead of primary color */
  border-radius: 50%;
  animation: pulse-clean 1.4s infinite ease-in-out; /* Smooth pulse instead of bounce */
  display: inline-block;
}

.typing-dot:nth-child(1) {
  animation-delay: 0s;
}

.typing-dot:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-dot:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes pulse-clean {
  0%, 60%, 100% {
    opacity: 0.3;
    transform: scale(0.8);
  }
  30% {
    opacity: 1;
    transform: scale(1);
  }
}

/* Chat input container */
.chat-input-container {
    display: flex;
    flex-direction: row; /* Row for compact single-line feel */
    align-items: center; /* Vertical center icons/input */
    justify-content: space-between;
    padding: 8px 8px;
    border-radius: var(--radius-lg) !important;
    background: var(--input-bar); /* Use config-driven color */
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    gap: 12px; /* Wider gap for breathing room */
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    width: auto;
    box-shadow: var(--shadow-sm);
    border: 1px solid var(--chat-input-border); /* Very subtle edge glow */
    margin-left: 16px;
    margin-right: 16px;
    margin-bottom: 0px;
    overflow: visible;

}

/* Mobile layout */
@media (max-width: 768px) {
  .chat-input-container {
    flex-direction: row !important;
    align-items: center !important;
    gap: 8px !important;
    min-height: 48px !important;
  }

  .chat-mobile-row {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    width: 100% !important;
  }

  .chat-input {
    min-height: 20px !important;
    font-size: 16px !important; /* Prevent zoom on iOS */
    flex: 1 !important;
  }

  .chat-emoji-button,
  .chat-attach-button,
  .chat-send-button {
    width: 36px !important;
    height: 36px !important;
    flex-shrink: 0 !important;
    margin-left: 0 !important; /* Remove auto margin for mobile */
  }

  .chat-send-button.voice-inline-button {
    width: 36px !important;
    padding: 0 12px !important;
    margin-left: 0 !important;
  }

  .chat-send-button.voice-inline-button.voice-btn--requesting,
  .chat-send-button.voice-inline-button.voice-btn--active {
    width: auto !important;
  }

  .chat-send-button {
    margin-left: auto !important; /* Push send button to the right */
  }

  .chat-emoji-button {
    margin-left: 0 !important; /* Emoji button next to send */
  }

  .chat-bottom-row {
    width: auto !important; /* Allow voice button to expand */
  }
}

/* Desktop layout */
@media (min-width: 769px) {
  .chat-input-container {
    flex-direction: row !important;
    align-items: center !important;
    gap: 8px !important;
    min-height: 48px !important;
  }

  .chat-mobile-row {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    width: 100% !important;
  }

  .chat-input {
    min-height: 20px !important;
    font-size: 15px !important; /* Keep desktop font size */
    flex: 1 !important;
  }

  .chat-emoji-button,
  .chat-attach-button,
  .chat-send-button {
    width: 36px !important;
    height: 36px !important;
    flex-shrink: 0 !important;
    margin-left: 0 !important; /* Remove auto margin for mobile */
  }

  .chat-send-button.voice-inline-button {
    width: 36px !important;
    padding: 0 12px !important;
    margin-left: 0 !important;
  }

  .chat-send-button.voice-inline-button.voice-btn--requesting,
  .chat-send-button.voice-inline-button.voice-btn--active {
    width: auto !important;
  }

  .chat-send-button {
    margin-left: auto !important; /* Push send button to the right */
  }

  .chat-emoji-button {
    margin-left: 0 !important; /* Emoji button next to send */
  }

  .chat-bottom-row {
    width: auto !important; /* Allow voice button to expand */
  }
}

/* Removed focus styling to keep input bar static */
/*
.chat-input-container:focus-within {
  box-shadow: none;
  border-color: var(--primary);
  border-width: 2px !important;
  background: rgba(255,255,255,1);
}
*/

.chat-input-container.disabled {
  opacity: 0.5;
  pointer-events: none;
  filter: grayscale(0.5);
}

.chat-emoji-button,
.chat-attach-button {
    background: none;
    border: none;
    cursor: pointer;
    padding: 8px;
    width: 40px;
    height: 40px;
    color: var(--text-secondary);
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    position: relative;
}

.chat-emoji-button:hover,
.chat-attach-button:hover {
    background: rgba(var(--primary-rgb), 0.1);
    color: var(--primary);
    transform: scale(1.08);
}

.chat-emoji-button:active,
.chat-attach-button:active {
    transform: scale(0.95);
}

.chat-emoji-button svg,
.chat-attach-button svg {
  width: 20px;
  height: 20px;
  stroke-width: 2;
  display: block; /* Added for Problem 2 */
}

/* Inner input/textarea styling (critical to avoid "grey" look) */
.chat-input {
    flex: 1;
    background: transparent; /* Or rgba(255,255,255,0.05) for faint frost */
    border: none;
    outline: none;
    color: var(--input-text); /* Use config-driven color */
    font-size: 15px;
    line-height: 1.5;
    min-height: 24px;
    resize: none;
    font-family: var(--font-family);
    transition: all 0.2s ease;
    overflow-y: auto;
    word-wrap: break-word;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
    margin-left: 12px;
    padding-top: 14px;
}

.chat-input::-webkit-scrollbar {
    width: 4px;
}

.chat-input::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 2px;
}

.chat-input::placeholder {
    color: var(--text-secondary); /* Subtle gray placeholder from config */
    font-weight: 400;
    opacity: 0.7;
}

.chat-send-button {
    background: var(--primary);
    color: var(--text-light);
    border: none;
    border-radius: 8px;
    width: 40px;
    height: 40px;
    cursor: pointer;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    display: flex;
    align-items: center;
    justify-content: center;
    transform: scale(1);
    box-shadow: 0 2px 8px rgba(var(--primary-rgb), 0.2);
    flex-shrink: 0;
    position: relative;
    opacity: 1;
    pointer-events: auto;
}

.chat-send-button:not(.active):not(.voice-inline-button) {
    opacity: 0.5;
    pointer-events: none;
}

.chat-send-button.active {
    opacity: 1;
    pointer-events: auto;
    box-shadow: 0 4px 12px rgba(var(--primary-rgb), 0.3);
}

.chat-send-button.active:hover {
    background: var(--primary-dark);
    transform: scale(1.05);
    box-shadow: 0 6px 16px rgba(var(--primary-rgb), 0.4);
}

.chat-send-button.active:active {
    transform: scale(0.95);
}

.chat-send-button svg {
    width: 20px;
    height: 20px;
    stroke-width: 2;
    transition: transform 0.2s ease;
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
}

.chat-send-button.active:hover svg {
    transform: translate(-50%, -50%) translateY(-2px);
}

.chat-send-button .sending-spinner {
  animation: spin 1s linear infinite;
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.voice-inline-button,
.chat-send-button.voice-inline-button {
    background: #111;
    color: #fff;
    border: none;
    border-radius: 8px;
    width: 40px;
    height: 40px;
    padding: 0 12px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1),
                padding 0.25s cubic-bezier(0.4, 0, 0.2, 1),
                background 0.25s cubic-bezier(0.4, 0, 0.2, 1),
                box-shadow 0.25s cubic-bezier(0.4, 0, 0.2, 1),
                transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2);
    flex-shrink: 0;
    overflow: hidden;
}

.voice-inline-button:hover,
.chat-send-button.voice-inline-button:hover {
    transform: translateY(-1px);
    box-shadow: 0 10px 20px rgba(0, 0, 0, 0.25);
}

.voice-inline-button:active,
.chat-send-button.voice-inline-button:active {
    transform: translateY(0);
}

.voice-inline-button .voice-btn-icon,
.chat-send-button.voice-inline-button .voice-btn-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
}

.voice-inline-button .voice-btn-label,
.chat-send-button.voice-inline-button .voice-btn-label {
    opacity: 0;
    width: 0;
    max-width: 0;
    overflow: hidden;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: #fff;
    display: inline-block;
    flex: 0 0 auto;
    visibility: hidden;
    transition: opacity 0.2s ease, max-width 0.25s ease;
}

.voice-btn--requesting,
.voice-btn--active {
    width: auto;
    max-width: 140px;
    justify-content: flex-start;
    padding-left: 10px;
    padding-right: 12px;
}

.voice-btn--requesting .voice-btn-label,
.voice-btn--active .voice-btn-label {
    opacity: 1 !important;
    width: auto !important;
    max-width: 80px !important;
    display: inline-flex !important;
    visibility: visible !important;
}

.voice-btn--requesting {
    background: #222;
}

.voice-btn--active {
    background: #0f172a;
}

.voice-btn--speaking {
    animation: none;
}

.voice-btn--listening {
    box-shadow: 0 0 0 4px rgba(15, 23, 42, 0.15);
}

.voice-btn--speaking .voice-btn-icon svg {
    animation: voiceIconPulse 0.9s ease-in-out infinite;
}

.chat-send-button.voice-inline-button svg {
    position: static;
    transform: none;
}

.voice-btn--listening .voice-btn-icon svg {
    transform: scale(1.05);
}

@keyframes voicePulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.05); }
}

@keyframes voiceIconPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.15); }
}

.voice-transcript-panel {
  align-self: stretch;
  margin: 6px 18px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--bubble-bot);
  border: 1px solid rgba(0, 0, 0, 0.06);
  font-family: inherit;
  color: var(--text-primary);
}

.voice-transcript-panel.is-collapsed .voice-transcript-body {
  display: none;
}

.voice-transcript-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-secondary);
}

.voice-transcript-title {
  font-weight: 500;
}

.voice-transcript-status {
  font-size: 11px;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.voice-transcript-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}

.voice-transcript-item {
  display: flex;
  gap: 8px;
  font-size: 13px;
  line-height: 1.4;
}

.voice-transcript-role {
  min-width: 36px;
  font-weight: 600;
  color: var(--text-secondary);
}

.voice-transcript-text {
  color: var(--text-primary);
  word-break: break-word;
}

.voice-transcript-item.is-live .voice-transcript-text {
  opacity: 0.75;
  font-style: italic;
}

.sending-dots span {
  animation: blink 1.4s infinite both;
  display: inline-block;
}

.sending-dots span:nth-child(2) {
  animation-delay: 0.2s;
}

.sending-dots span:nth-child(3) {
  animation-delay: 0.4s;
}

/* Quick replies */
.quickRepliesContainer {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: center;
  padding: 0 16px 8px 48px;
  animation: fadeInUp 0.3s ease-out;
  margin-top: 4px;
  position: relative;
  z-index: 50;
}

.quick-reply-button {
  background: var(--options-background);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  color: var(--text-primary);
  border: 1px solid var(--options-border);
  border-radius: 20px;
  padding: 8px 16px;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  min-width: 44px;
  min-height: 36px;
  font-weight: 500;
  font-family: 'Plus Jakarta Sans', var(--font-family);
  position: relative;
  overflow: hidden;
  letter-spacing: -0.01em;
  font-size: 14px;
  white-space: nowrap;
}



.quick-reply-button::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(120deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.2) 50%, rgba(255,255,255,0) 100%);
  transform: translateX(-100%);
  transition: transform 0.6s ease;
}

.quick-reply-button:hover {
  transform: translateY(-2px);
}

.quick-reply-button:hover::before {
  transform: translateX(100%);
}

.quick-reply-button:active {
  transform: translateY(1px);
}

.quick-reply-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.quick-reply-button:not(:last-child) {
  animation-delay: calc(0.1s * var(--index, 0));
}

/* Reset chat button */
.reset-chat-button {
  background: none;
  border: none;
  color: var(--primary);
  font-size: 12px;
  cursor: pointer;
  margin: 8px auto;
  display: flex;
  align-items: center;
  gap: 4px;
  display: none;
}

/* Emoji picker */
.emoji-picker {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    background: var(--background);
    border: 1px solid rgba(0, 0, 0, 0.1);
    border-radius: 12px;
    padding: 12px;
    display: none;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
    box-shadow:
        0 8px 24px rgba(0, 0, 0, 0.12),
        0 4px 8px rgba(0, 0, 0, 0.08);
    animation: emojiPickerIn 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    max-width: 280px;
    z-index: 1000;
}

.emoji-picker.show {
    display: grid;
}

@keyframes emojiPickerIn {
    from {
        opacity: 0;
        transform: translateY(8px) scale(0.95);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

.emoji-button {
    background: none;
    border: none;
    font-size: 24px;
    cursor: pointer;
    padding: 8px;
    min-width: 44px;
    min-height: 44px;
    border-radius: 8px;
    transition: all 0.15s ease;
    display: flex;
    align-items: center;
    justify-content: center;
}

.emoji-button:hover {
    background: rgba(var(--primary-rgb), 0.1);
    transform: scale(1.15);
}

.emoji-button:active {
    transform: scale(0.95);
}

/* Calendly overlay */
.calendly-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--background);
  display: flex;
  flex-direction: column;
  animation: fadeIn 0.2s;
  z-index: 1000;
}

.calendly-iframe {
  flex: 1;
  border: none;
}

.calendly-overlay-close {
  position: absolute;
  top: 12px;
  right: 12px;
  background: none;
  border: 2px solid var(--primary);
  color: var(--primary);
  width: 28px;
  height: 28px;
  border-radius: 50%;
  cursor: pointer;
  min-width: 44px;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1001;
  transition: all 0.2s ease;
}

.calendly-overlay-close:hover {
  background: var(--primary);
  color: var(--text-light);
  transform: scale(1.1);
}

/* Form container */
.form-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  animation: fadeInUp 0.3s ease-out;
  background: var(--bubble-bot-dark);
  border-radius: 4px 18px 18px 18px;
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--bubble-border);
  margin: 8px 0;
  align-self: flex-start;
  max-width: 420px;
  width: 100%;
  box-sizing: border-box;
  font-family: 'Plus Jakarta Sans', var(--font-family);
  font-size: 15px;
}

.form-container input,
.form-container textarea,
.form-container button {
  font-family: 'Plus Jakarta Sans', var(--font-family);
}

.messages-container .form-container {
  max-height: none;
  overflow: visible;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 4px;
}

.form-input {
  background: rgba(255,255,255,0.9);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 12px 16px;
  font-size: 15px;
  transition: all 0.3s ease;
  width: 100%;
  box-shadow: inset 0 1px 2px rgba(0,0,0,0.05);
}

.form-input--minimal {
  border: 1px solid transparent;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.95);
  font-size: 16px;
  padding: 14px 16px;
  box-shadow: inset 0 1px 2px rgba(0,0,0,0.04);
}

.form-input--minimal:focus {
  border-color: rgba(var(--primary-rgb, 67, 97, 238), 0.35);
  box-shadow: 0 0 0 3px rgba(var(--primary-rgb, 67, 97, 238), 0.12);
}

.form-input:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(var(--primary-rgb, 67, 97, 238), 0.15), inset 0 1px 2px rgba(0,0,0,0.05);
  outline: none;
}

/* Only show error border if input is both invalid and touched */
.form-input:invalid {
  border-color: var(--border);
  box-shadow: inset 0 1px 2px rgba(0,0,0,0.05);
}

.form-input.touched:invalid {
  border-color: var(--error);
  box-shadow: 0 0 0 3px rgba(var(--error-rgb, 239, 68, 68), 0.15), inset 0 1px 2px rgba(0,0,0,0.05);
}

.form-input.valid {
  border-color: var(--success);
  box-shadow: 0 0 0 3px rgba(var(--success-rgb, 10, 197, 179), 0.15), inset 0 1px 2px rgba(0,0,0,0.05);
}

.form-error {
  color: var(--error);
  font-size: 12px;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
  animation: fadeIn 0.2s;
}

.form-success {
  color: var(--success);
  font-size: 12px;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
  animation: fadeIn 0.2s;
}

.form-privacy {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.4;
}

.form-option-button {
  background: var(--primary);
  color: var(--text-light);
  border: none;
  border-radius: 999px;
  padding: 10px 16px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  transition: background 0.2s ease, box-shadow 0.2s ease;
  box-shadow: 0 1px 4px rgba(0,0,0,0.12);
  outline: none;
}

.form-option-button:hover {
  background: var(--primary-dark);
  box-shadow: 0 2px 6px rgba(0,0,0,0.14);
}

.form-option-button:active {
  background: var(--primary-dark);
  box-shadow: 0 1px 3px rgba(0,0,0,0.12);
}

.form-option-button.is-selected {
  box-shadow: 0 0 0 3px rgba(var(--primary-rgb, 67, 97, 238), 0.2);
}

.form-option-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  box-shadow: none;
}

.submit-button {
  background: linear-gradient(135deg, var(--primary), var(--primary-dark));
  color: var(--text-light);
  border: none;
  border-radius: var(--radius-sm);
  padding: 14px 20px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  min-width: 44px;
  min-height: 44px;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: 0 2px 5px rgba(0,0,0,0.1);
}

.submit-button::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(120deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.3) 50%, rgba(255,255,255,0) 100%);
  transform: translateX(-100%);
  transition: transform 0.7s ease;
}

.submit-button:hover::before {
  transform: translateX(100%);
}

.submit-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 8px rgba(0,0,0,0.15);
}

.submit-button:active {
  transform: translateY(1px);
  box-shadow: 0 2px 3px rgba(0,0,0,0.1);
}

.submit-button:disabled {
  background: var(--text-secondary);
  opacity: 0.7;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.submit-button .spinner {
  animation: spin 1s linear infinite;
  margin-right: 0;
}

.submit-button.success {
  background: var(--success);
}

.submit-button.success .success-icon {
  animation: scaleIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.step-indicator {
  display: flex;
  gap: 6px;
  justify-content: center;
  padding: 8px;
}

.step-dot {
  width: 8px;
  height: 8px;
  background: var(--text-secondary);
  border-radius: 50%;
  transition: background 0.3s;
}

.step-dot.active {
  background: var(--primary);
}

/* Feedback container */
.feedback-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  align-items: center;
  animation: fadeIn 0.2s;
}

.feedback-star {
  font-size: 24px;
  cursor: pointer;
  transition: transform 0.2s;
  color: var(--text-secondary);
}

.feedback-star:hover,
.feedback-star.active {
  transform: scale(1.2);
  color: var(--accent);
}

/* Voice recording */
.voice-recording-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  background: rgba(255,255,255,0.95);
  border-radius: var(--radius-lg);
  margin: 12px;
  border: 1px solid var(--primary);
  box-shadow: 0 2px 8px rgba(0,0,0,0.05);
  animation: pulse 1.5s infinite;
}

.recording-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--error);
  font-weight: 500;
}

.recording-indicator .pulse {
  width: 10px;
  height: 10px;
  background-color: var(--error);
  border-radius: 50%;
  animation: pulse 1s infinite;
}

.recording-timer {
  font-size: 14px;
  color: var(--text-primary);
}

.recording-controls {
  display: flex;
  gap: 8px;
}

.recording-button {
  background: none;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  transition: all 0.2s;
}

.recording-button.stop {
  background: var(--error);
  color: white;
}

.recording-button.send {
  background: var(--primary);
  color: white;
}

.recording-button.cancel {
  background: var(--text-secondary);
  color: white;
}

.recording-button:hover {
  transform: scale(1.1);
}

.recording-waveform {
  flex: 1;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
}

.waveform-bar {
  width: 3px;
  height: 100%;
  background-color: var(--primary);
  margin: 0 2px;
  border-radius: 2px;
  animation: recording-bar 0.5s infinite alternate;
}

@keyframes recording-bar {
  0% {
    height: 10%;
  }
  100% {
    height: 80%;
  }
}

/* Audio message */
.audio-message {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: var(--bubble-bot);
  border-radius: 18px;
  margin-top: 8px;
}

.audio-message.user {
  background: var(--bubble-user);
  color: var(--text-light);
}

.audio-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.audio-play-button {
  background: var(--primary);
  color: white;
  border: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s;
}

.audio-play-button:hover {
  transform: scale(1.1);
}

.audio-play-button.playing {
  background: var(--text-secondary);
}

.audio-waveform {
  width: 100px;
  height: 20px;
  background: rgba(0,0,0,0.1);
  border-radius: 10px;
  overflow: hidden;
  position: relative;
}

.audio-progress {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: rgba(255,255,255,0.2);
  width: 0%;
  transition: width 0.1s linear;
}

.audio-duration {
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 40px;
  text-align: right;
}

/* File preview */
.file-preview {
  max-width: 100px;
  margin-top: 8px;
  border-radius: var(--radius-sm);
}

/* Loading indicator */
.loading-indicator {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  margin: 10px auto;
  animation: fadeIn 0.3s ease-out;
}

.loading-spinner {
  width: 30px;
  height: 30px;
  border: 3px solid rgba(0, 0, 0, 0.1);
  border-radius: 50%;
  border-top-color: var(--primary);
  animation: spin 1s ease-in-out infinite;
  margin-bottom: 10px;
}

.loading-text {
  color: var(--text-secondary);
  font-size: 14px;
}

/* New conversation button */
.new-conversation-container {
  display: flex;
  justify-content: center;
  margin-top: auto; /* Pushes it to the bottom of the flex container */
  margin-bottom: 38px; /* Lifts it 38px from the bottom of its parent */
  padding-top: 16px; /* Adds space above the button */
  animation: fadeIn 0.3s ease-out;
}

.new-conversation-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: var(--primary);
  color: white;
  border: none;
  border-radius: 20px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  transition: all 0.2s ease;
}

.new-conversation-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
}

/* Chat trust badge */
.chat-trust-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 16px;
  margin: 6px 16px 12px 16px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.05);
  border-radius: 20px;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  opacity: 0.8;
  transition: opacity 0.2s ease;
}

.chat-trust-badge:hover {
  opacity: 1;
}

.chat-trust-badge svg {
  opacity: 0.7;
  flex-shrink: 0;
}

.chat-trust-badge span {
  white-space: nowrap;
  font-family: var(--font-family);
  letter-spacing: -0.01em;
}

/* Position the "Start chatting" button container */
.messages-view-container > div:first-child {
  position: absolute; /* Position it relative to its parent container */
  bottom: 100px; /* Place it 100px above the bottom navigation */
  left: 0;
  right: 0;
  text-align: center; /* Keep the button centered */
  padding-top: 16px; /* Add 16px padding above the button */
  padding-left: 16px; /* Maintain existing horizontal padding */
  padding-right: 16px; /* Maintain existing horizontal padding */
  padding-bottom: 24px; /* Maintain existing bottom padding */
  z-index: 10; /* Ensure it's layered correctly */
}

/* AI Indicator */
.ai-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
  font-weight: 500;
}

.ai-dot {
  width: 8px;
  height: 8px;
  background: #10B981; /* Professional green color */
  border-radius: 50%;
  position: relative;
  animation: ai-pulse 3s ease-in-out infinite;
}

.ai-dot::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 100%;
  height: 100%;
  background: inherit;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  animation: ai-pulse-ring 3s ease-in-out infinite;
}

@keyframes ai-pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.85;
    transform: scale(1.05);
  }
}

@keyframes ai-pulse-ring {
  0%, 100% {
    opacity: 0.4;
    transform: translate(-50%, -50%) scale(1);
  }
  50% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.3);
  }
}
`,O=`.widget-preview-shell {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

#adealo-widget-container {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  padding: 14px 14px 10px;
  overflow: hidden;
  display: block;
}

#adealo-widget-container .adealo-widget {
  width: min(400px, 100%);
  max-width: 100%;
  height: min(820px, 100%);
  max-height: calc(100% - (var(--launcher-size, 48px) + 14px));
}

#adealo-widget-container .adealo-widget-button {
  position: absolute;
  bottom: 0;
  right: 0;
}

#adealo-widget-container .messages-container {
  flex: 1;
}

#adealo-widget-container .preview-banner {
  align-self: flex-start;
  margin: 6px 0 12px;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  color: rgba(15, 23, 42, 0.7);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

#adealo-widget-container .content-area {
  min-height: 0;
}

#adealo-widget-container .chat-input-container {
  margin-bottom: 14px;
}

.preview-message-user {
  display: flex;
  flex-direction: row-reverse;
  align-items: flex-end;
  gap: 8px;
}

.preview-message-user .message-timestamp {
  margin-bottom: 4px;
}

.preview-message-user .message-bubble-user {
  margin-left: auto;
}

.preview-message-bot {
  width: 100%;
}
`,X=t=>{if(!t)return null;const r=t.replace("#","").trim();if(r.length===3){const d=Number.parseInt(r[0]+r[0],16),o=Number.parseInt(r[1]+r[1],16),g=Number.parseInt(r[2]+r[2],16);return Number.isNaN(d)||Number.isNaN(o)||Number.isNaN(g)?null:{r:d,g:o,b:g}}if(r.length!==6)return null;const a=Number.parseInt(r.slice(0,2),16),l=Number.parseInt(r.slice(2,4),16),c=Number.parseInt(r.slice(4,6),16);return Number.isNaN(a)||Number.isNaN(l)||Number.isNaN(c)?null:{r:a,g:l,b:c}},s=(t,r)=>{const a=X(t);return a?`${a.r}, ${a.g}, ${a.b}`:r},D=(t,r,a)=>Math.min(a,Math.max(r,t));function J({widget:t,className:r,previewState:a="expanded",theme:l="light",previewScenario:c="lead"}){const d=i.useRef(null),[o,g]=i.useState(null),[b,u]=i.useState(a!=="initial");i.useEffect(()=>{if(!d.current)return;const e=d.current.shadowRoot??d.current.attachShadow({mode:"open"});g(e)},[]);const z=i.useMemo(()=>`${$}
${U}
${W}
${O}`,[]);i.useEffect(()=>{if(!o)return;let e=o.querySelector("#widget-preview-style");e||(e=document.createElement("style"),e.id="widget-preview-style",o.appendChild(e)),e.textContent=z},[o,z]),i.useEffect(()=>{u(a!=="initial")},[a]);const C=i.useMemo(()=>{const e=t.design,p=e.primaryColor||"#4361EE",j=e.hoverColor||e.secondaryColor||"#3A56D4",F=e.secondaryColor||"#FFFFFF",v=e.backgroundColor||"#FFFFFF",y=e.textColor||"#1A1A2E",I="#6B7280",N="#FFFFFF",w=D(Number(e.borderRadius??24),8,28),A=e.launcher?.size??48,m=l==="dark",M=m?"#0F172A":"#FFFFFF",P=m?"#0B1220":"#FFFFFF",k=m?"#1F2937":"#F3F4F6",x=m?"rgba(148,163,184,0.2)":"rgba(15, 23, 42, 0.08)";return{"--primary":p,"--primary-dark":j,"--accent":F,"--background":v,"--background-dark":"#0A0E17","--bubble-user":p,"--bubble-bot":k,"--bubble-bot-dark":k,"--bubble-border":x,"--text-primary":y,"--text-secondary":I,"--text-light":N,"--border":"#E5E7EB","--border-dark":"#374151","--chat-header":M,"--chat-header-border":x,"--chat-input-border":x,"--widget-border":x,"--input-bar":P,"--input-text":y,"--options-background":v,"--options-border":x,"--font-family":e.fontFamily||"Inter","--launcher-size":`${A}px`,"--launcher-shape":e.launcher?.shape==="rounded-square"?"square":"circle","--radius-lg":`${w}px`,"--radius-md":`${Math.max(10,Math.round(w*.7))}px`,"--radius-sm":`${Math.max(6,Math.round(w*.45))}px`,"--primary-rgb":s(p,"67, 97, 238"),"--primary-dark-rgb":s(j,"58, 86, 212"),"--accent-rgb":s(F,"255, 107, 107"),"--text-primary-rgb":s(y,"26, 26, 46"),"--text-light-rgb":s(N,"255, 255, 255"),"--text-secondary-rgb":s(I,"107, 114, 128"),"--border-rgb":"229, 231, 235","--background-rgb":s(v,"255, 255, 255"),"--bubble-user-rgb":s(p,"67, 97, 238"),"--bubble-bot-rgb":s(k,"243, 244, 246")}},[l,t.design]),f=t.chatConfig?.teamName||t.content.hostName||t.content.title||"AI Assistant",Y=t.chatConfig?.responseTime||t.content.hostTitle||t.content.description||"Support",h=t.content.welcomeMessage||t.chatConfig?.aiWelcomeMessage||"Hi there! How can we help you today?",E=t.chatConfig?.inputPlaceholder||"Type your message...",q=i.useMemo(()=>{const e={lead:[{sender:"bot",text:h},{sender:"user",text:"We’re evaluating pricing for a 10‑person team."},{sender:"bot",text:"Great — I can share pricing or connect you with sales. Which do you prefer?"}],support:[{sender:"bot",text:h},{sender:"user",text:"Our webhook isn’t firing after install."},{sender:"bot",text:"Thanks — which platform are you using? I can guide you or loop in support."}],handoff:[{sender:"bot",text:h},{sender:"user",text:"Yes, please connect me to sales."},{sender:"bot",text:"Got it — a teammate will join shortly. Can I grab your email?"}]};return e[c]||e.lead},[h,c]),S=n.jsx("div",{className:"widget-preview-shell",children:n.jsxs("div",{id:"adealo-widget-container",className:"adealo-widget-vars",style:C,children:[n.jsxs("div",{className:`adealo-widget ${b?"visible":""}`,style:{display:b?"flex":"none",position:"absolute",bottom:"calc(var(--launcher-size, 48px) + 10px)",right:"0"},children:[n.jsxs("div",{className:"chat-header",children:[n.jsxs("div",{className:"chat-header-content",children:[n.jsx("div",{className:"chat-header-avatar",children:t.content.hostPhoto?n.jsx("img",{src:t.content.hostPhoto,alt:f}):n.jsx("span",{children:f.trim().charAt(0).toUpperCase()||"A"})}),n.jsxs("div",{className:"chat-info",children:[n.jsx("div",{className:"chat-header-name",children:f}),n.jsx("div",{className:"chat-header-subtitle",children:Y})]})]}),n.jsx("div",{className:"chat-header-right",children:n.jsx("button",{type:"button",className:"chat-header-close","aria-label":"Close widget",onClick:()=>u(!1),children:n.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"20",height:"20",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",children:n.jsx("path",{d:"M18 6L6 18M6 6l12 12"})})})})]}),n.jsxs("div",{className:"content-area",children:[n.jsxs("div",{className:"messages-container",children:[n.jsx("div",{className:"preview-banner",children:"Preview mode"}),q.map((e,p)=>e.sender==="bot"?n.jsxs("div",{className:"message-wrapper-bot preview-message-bot",children:[n.jsx("div",{className:"message-timestamp",children:"AI Agent · Just now"}),n.jsx("div",{className:"message-bubble-bot",children:e.text})]},`bot-${p}`):n.jsxs("div",{className:"preview-message-user",children:[n.jsx("div",{className:"message-bubble-user",children:e.text}),n.jsx("div",{className:"message-timestamp",children:"Just now"})]},`user-${p}`))]}),n.jsxs("div",{className:"chat-input-container",children:[n.jsx("button",{type:"button",className:"chat-emoji-button","aria-label":"Emoji",children:n.jsxs("svg",{xmlns:"http://www.w3.org/2000/svg",width:"20",height:"20",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",children:[n.jsx("circle",{cx:"12",cy:"12",r:"10"}),n.jsx("path",{d:"M8 14s1.5 2 4 2 4-2 4-2"}),n.jsx("path",{d:"M9 9h.01"}),n.jsx("path",{d:"M15 9h.01"})]})}),n.jsx("textarea",{className:"chat-input",placeholder:E,value:"",readOnly:!0}),n.jsx("button",{type:"button",className:"chat-send-button active","aria-label":"Send",children:n.jsxs("svg",{xmlns:"http://www.w3.org/2000/svg",width:"20",height:"20",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",children:[n.jsx("path",{d:"M22 2L11 13"}),n.jsx("path",{d:"M22 2L15 22L11 13L2 9L22 2Z"})]})})]})]})]}),n.jsxs("div",{className:`adealo-widget-button ${t.design.launcher?.shape==="rounded-square"?"square":""}`,role:"button","aria-label":b?"Close chat":"Open chat",onClick:()=>u(e=>!e),children:[n.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",className:"launcher-icon chat-icon",style:{display:b?"none":"block"},children:n.jsx("path",{d:"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"})}),n.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",className:"launcher-icon chevron-icon",style:{display:b?"block":"none"},children:n.jsx("polyline",{points:"18 15 12 9 6 15"})}),n.jsx("span",{className:"unread-badge",style:{display:"none"},children:"0"})]})]})});return n.jsx(R,{variant:"flat",className:`relative h-full w-full overflow-hidden rounded-2xl border border-muted/60 bg-card py-0 gap-0 ${r||""}`,children:n.jsxs(L,{className:"relative h-full p-0",children:[n.jsx("div",{ref:d,className:"h-full w-full"}),o?B.createPortal(S,o):null]})})}export{J as F};
