import React, { useEffect, useState, useRef } from 'react';
import { Helmet } from 'react-helmet';

/**
 * ADEALO - ELITE SAAS LANDING PAGE (FINAL - PIXEL PERFECT)
 * MVP-READY: Premium, clean, and confident
 */

// --- SEO HEAD COMPONENT ---
const SEOHead = () => (
  <Helmet>
    <title>Adealo - AI Sales Assistant | Automate Demos & Support</title>
    <meta name="description" content="Turn website traffic into qualified pipeline with AI. Engage visitors instantly, book demos automatically, and handle support conversations. No code required." />
    <meta name="keywords" content="AI sales assistant, automated demos, customer support AI, lead qualification, visitor engagement, booking automation, sales automation" />
    
    {/* Open Graph */}
    <meta property="og:title" content="Adealo - Turn Traffic into Pipeline" />
    <meta property="og:description" content="AI engages visitors instantly, books demos automatically. Live on your site in minutes." />
    <meta property="og:image" content="/og-image.png" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://adealo.com" />
    
    {/* Structured Data */}
    <script type="application/ld+json">
      {JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        "name": "Adealo",
        "applicationCategory": "BusinessApplication",
        "operatingSystem": "Cloud-based",
        "offers": {
          "@type": "AggregateOffer",
          "lowPrice": "0",
          "highPrice": "Custom",
          "priceCurrency": "USD"
        },
        "description": "AI-powered sales assistant that books demos and handles support automatically",
        "author": {
          "@type": "Organization",
          "name": "Adealo",
          "url": "https://adealo.com"
        }
      })}
    </script>
  </Helmet>
);

const Logo = ({ size = 28, dark = false }: { size?: number, dark?: boolean }) => {
  // Use your local logo files - ensure they exist in your public folder
  const logoSrc = dark ? '/Emblem.png' : '/adealo_logo.svg';
  return (
    <img 
      src={logoSrc} 
      width={size} 
      height={size} 
      alt="Adealo" 
      style={{ display: 'block', objectFit: 'contain' }}
    />
  );
};

const Navbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav className={`navbar_component ${scrolled ? 'scrolled' : ''}`}>
      <div className="navbar_container">
        <div className="navbar-content">
          <div className="logo-wrapper">
             <a href="/" className="navbar_logo-link">
                <Logo size={32} dark={false} />
             </a>
          </div>
          <div className="navbar-links desktop-only">
            <div className="nav-link-wrapper">
               <a href="#product" className="navbar-link">Product</a>
               <a href="#dashboard" className="navbar-link">Dashboard</a>
               <a href="#features" className="navbar-link">Features</a>
               <a href="#pricing" className="navbar-link">Pricing</a>
            </div>
          </div>
          <div className="navbar_button-wrapper desktop-only">
             <a href="/login" className="navbar-link" style={{ marginRight: '16px', fontSize: '14px', fontWeight: 500 }}>Log in</a>
             <a href="/signup" className="btn-nav-primary">Get Started</a>
          </div>
          <div className="navbar_menu-button" onClick={() => setMobileOpen(!mobileOpen)}>
             <div className="menu-icon">
                <div className="menu-icon_line-top"></div>
                <div className="menu-icon_line-middle"></div>
                <div className="menu-icon_line-bottom"></div>
             </div>
          </div>
        </div>
      </div>
      
      {mobileOpen && (
        <div className="mobile-menu-dropdown">
           <a href="#product" onClick={() => setMobileOpen(false)}>Product</a>
           <a href="#dashboard" onClick={() => setMobileOpen(false)}>Dashboard</a>
           <a href="#features" onClick={() => setMobileOpen(false)}>Features</a>
           <a href="#pricing" onClick={() => setMobileOpen(false)}>Pricing</a>
           <a href="/login" className="mobile-link" onClick={() => setMobileOpen(false)}>Log in</a>
           <div className="mobile-cta-group">
             <a href="/signup" className="btn btn-primary btn-wide">Get Started</a>
           </div>
        </div>
      )}
    </nav>
  );
};

const TypingDots = () => (
  <div className="typing-indicator">
    <span></span>
    <span></span>
    <span></span>
  </div>
);

// --- CHAT DEMO (Auto Loop with Typing) ---
type ChatDemoMessage = {
  role: 'agent' | 'user' | 'system' | 'system-event' | 'human';
  text: string;
  type?: 'calendar' | 'options';
  options?: string[];
};

const ChatDemo = () => {
  const [activeScenario, setActiveScenario] = useState<'sales' | 'support'>('sales');
  const chatBodyRef = useRef<HTMLDivElement>(null);
  const [isTyping, setIsTyping] = useState(false);
  
  // Sales Scenario Data
  const salesMessages: ChatDemoMessage[] = [
    { role: 'agent', text: 'Hey 👋\nAre you looking at Adealo for sales, support, or both?' },
    { role: 'user', text: 'Mostly sales, but support too.' },
    { role: 'agent', text: 'Got it.\nRoughly how big is your team?' },
    { role: 'user', text: 'Around 20 people.' },
    { role: 'agent', text: 'Perfect! Teams that size use Adealo to:\n– Engage visitors automatically\n– Answer pricing & product questions\n– Book demos without follow-up\n\nWhat’s the main goal right now?', type: 'options', options: ['Increase demos', 'Reduce questions', 'Both'] },
    { role: 'user', text: 'Both.' },
    { role: 'agent', text: 'Makes sense.\n\nWant me to book a quick demo?\n20 minutes, no slides.' },
    { role: 'user', text: 'Sure.' },
    { role: 'agent', text: 'Great.\nWhat’s the best work email for the invite?' },
    { role: 'user', text: 'alex@company.com' },
    { role: 'agent', text: 'Thanks.\nPick a time 👇', type: 'calendar' },
    { role: 'user', text: 'Tomorrow at 14:30' },
    { role: 'agent', text: 'Booked ✅\nCalendar invite sent to alex@company.com.' },
    { role: 'system', text: 'Qualified lead\nTeam size: 20\nUse case: Sales + Support\nPage: Pricing\nDemo booked → HubSpot deal created' }
  ];

  // Support Scenario Data
  const supportMessages: ChatDemoMessage[] = [
    { role: 'agent', text: 'Hi there! I’m Adealo. How can I help you today?' },
    { role: 'user', text: 'I’m getting a 403 error when hitting the bulk export API.' },
    { role: 'agent', text: 'I can help with that. Are you using the v1 or v2 endpoint?' },
    { role: 'user', text: 'v2. My API key has admin permissions.' },
    { role: 'agent', text: 'I see. 403 errors usually imply a scope issue, even with admin keys. Since this requires checking your specific account logs, let me loop in a technical specialist.' },
    { role: 'system-event', text: 'Johanna has joined the chat' },
    { role: 'human', text: 'Hi! Johanna here @ Support 👋\nI see you\'re hitting 403s on v2. I\'m checking your token scopes now... Ah, looks like the "export:read" scope is missing from your generated key.' }
  ];

  const [currentScenarioData, setCurrentScenarioData] = useState<ChatDemoMessage[]>(salesMessages);
  const [messages, setMessages] = useState<ChatDemoMessage[]>([salesMessages[0]]);
  const [step, setStep] = useState(0);
  const [agentName, setAgentName] = useState('Adealo AI Agent');

  // Reset and switch scenarios
  useEffect(() => {
    setStep(0);
    setAgentName('Adealo AI Agent');
    setIsTyping(false);
    if (activeScenario === 'sales') {
      setCurrentScenarioData(salesMessages);
      setMessages([salesMessages[0]]);
    } else {
      setCurrentScenarioData(supportMessages);
      setMessages([supportMessages[0]]);
    }
  }, [activeScenario]);

  // Auto-scroll with smooth behavior
  const scrollToBottom = () => {
    if (chatBodyRef.current) {
      setTimeout(() => {
        if (chatBodyRef.current) {
          chatBodyRef.current.scrollTo({
            top: chatBodyRef.current.scrollHeight,
            behavior: 'smooth'
          });
        }
      }, 50);
    }
  };

  // Simulation Loop with Typing Indicator
  useEffect(() => {
    let timer: any;
    
    if (step < currentScenarioData.length - 1) { 
      const nextMsgIndex = step + 1;
      const nextMsg = currentScenarioData[nextMsgIndex];
      const isAgent = nextMsg.role === 'agent' || nextMsg.role === 'human';
      
      // Determine delays
      const typingDelay = isAgent ? (nextMsg.text && nextMsg.text.length > 50 ? 1500 : 1000) : 600;
      const readDelay = nextMsg.role.includes('system') ? 1200 : 1000;

      if (isAgent) {
        // Show typing indicator first
        timer = setTimeout(() => {
          setIsTyping(true);
          scrollToBottom(); // Ensure typing indicator pushes scroll
          
          // Then show message after typing delay
          setTimeout(() => {
            setIsTyping(false);
            setMessages(prev => [...prev, nextMsg]);
            setStep(s => s + 1);
            if (activeScenario === 'support' && nextMsg.role === 'human') {
               setAgentName('Johanna @ Support');
            }
            setTimeout(scrollToBottom, 100);
          }, typingDelay);
        }, readDelay);
      } else {
        // User/System message (immediate or short delay)
        timer = setTimeout(() => {
          setMessages(prev => [...prev, nextMsg]);
          setStep(s => s + 1);
          setTimeout(scrollToBottom, 100);
        }, readDelay);
      }
      
      return () => clearTimeout(timer);
    } else {
      // Loop Logic: Switch scenario after delay
      const resetTimer = setTimeout(() => {
        setActiveScenario(prev => prev === 'sales' ? 'support' : 'sales');
      }, 6000);
      return () => clearTimeout(resetTimer);
    }
  }, [step, currentScenarioData, activeScenario]);

  return (
    <div className="demo-visual-wrapper reveal-on-scroll">
      <div className="chat-widget-mock glass-card">
        <div className={`widget-header ${activeScenario === 'support' && agentName.includes('Johanna') ? 'header-human' : ''}`}>
          <div className="flex-center gap-2">
            {activeScenario === 'support' && agentName.includes('Johanna') ? (
              <div className="avatar-human">J</div>
            ) : (
              <Logo size={18} dark={true} />
            )}
            <div className="agent-meta">
                <span className="eyebrow-small" style={{color: 'white', opacity: 0.9, fontWeight: 700, fontSize: '13px', display: 'block', lineHeight: 1}}>{agentName}</span>
                <span className="scenario-label">{activeScenario === 'sales' ? 'Sales Bot' : 'Support Handoff'}</span>
            </div>
          </div>
          <div className="status-indicator">
            <span className="pulse-dot-green" /> Live demo
          </div>
        </div>
        <div className="chat-body" ref={chatBodyRef}>
          {messages.map((m, i) => {
             if (m.role === 'system-event') {
                return (
                   <div key={i} className="system-event-message">
                      <span>{m.text}</span>
                   </div>
                );
             }
             if (m.role === 'system') {
                return (
                 <div key={i} className="chat-bubble-container system">
                    <div className="system-note">
                      <div className="note-label">Internal Note</div>
                      <div className="system-note-content">
                        {m.text.split('\n').map((line, idx) => (
                            <div key={idx}>{line}</div>
                        ))}
                      </div>
                    </div>
                 </div>
                );
             }
             return (
              <div key={i} className={`chat-bubble-container ${m.role === 'human' ? 'agent' : m.role}`}>
                 <div className={`chat-bubble ${m.role === 'human' ? 'agent human' : m.role}`}>
                   {m.text && m.text.split('\n').map((line, idx) => (
                     <div key={idx} style={{ minHeight: line === '' ? 8 : 'auto' }}>{line}</div>
                   ))}
                   
                   {m.type === 'calendar' && (
                     <div className="chat-options vertical">
                       <div className="chat-option-btn">Tomorrow · 10:00</div>
                       <div className="chat-option-btn">Tomorrow · 14:30</div>
                       <div className="chat-option-btn">Thursday · 09:00</div>
                     </div>
                   )}

                   {m.type === 'options' && m.options && (
                      <div className="chat-options">
                        {m.options.map((opt, oid) => (
                           <div key={oid} className="chat-option-btn">{opt}</div>
                        ))}
                      </div>
                   )}
                 </div>
              </div>
             );
          })}
          
          {isTyping && (
             <div className="chat-bubble-container agent">
                <div className="chat-bubble agent" style={{ padding: '12px 18px' }}>
                   <TypingDots />
                </div>
             </div>
          )}
        </div>
        <div className="chat-input-mock">
          <span>Type your message...</span>
          <div className="send-icon">↗</div>
        </div>
      </div>
      <div className="glow-behind-demo" />
    </div>
  );
};

const Hero = () => {
  // Add parallax effect - reduced intensity for calmer feel
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const x = (e.clientX / window.innerWidth - 0.5) * 7; // Reduced from 10 to 7
      const y = (e.clientY / window.innerHeight - 0.5) * 7; // Reduced from 10 to 7
      setOffset({ x, y });
    };
    
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <header id="hero" className="hero_section">
      <div className="hero_container">
        <div className="hero_content reveal-on-scroll">
          <div className="hero-badge">
             <span className="pulse-dot"></span> For modern revenue teams
          </div>
          <h1 className="heading-style-h1">Turn traffic into qualified pipeline.</h1>
          <p>AI engages visitors instantly, books demos automatically, and handles support conversations.</p>
          
          <div className="hero-cta-group">
            <a href="/signup" className="btn-primary large pulse-hover">Get Started</a>
            <a href="#features" className="btn-secondary large">See demo</a>
          </div>
          
          <div className="setup-assurance">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
              <path d="M20 6L9 17l-5-5"/>
            </svg>
            <span>Live in minutes • No code required</span>
          </div>
        </div>
        <div className="hero_visual">
          <div className="chat-perspective-wrapper" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
             <ChatDemo />
          </div>
        </div>
      </div>
    </header>
  );
};

// Feature Tabs with proper tab switching
const FeatureTabs = () => {
  const [activeTab, setActiveTab] = useState(0);

  const tabs = [
    {
      id: 0,
      title: "Proactive Engagement",
      desc: "AI starts conversations automatically to help visitors instantly.",
      icon: (active: boolean) => (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={active ? "#2563eb" : "currentColor"} strokeWidth="2">
           <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
           <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      )
    },
    {
      id: 1,
      title: "Smart Qualify",
      desc: "AI understands intent, asks questions, and books demos on the spot.",
      icon: (active: boolean) => (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={active ? "#2563eb" : "currentColor"} strokeWidth="2">
           <path d="M9 11l3 3L22 4" />
           <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
        </svg>
      )
    },
    {
      id: 2,
      title: "Handover",
      desc: "Seamless handoff to sales or support — with full conversation history.",
      icon: (active: boolean) => (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={active ? "#2563eb" : "currentColor"} strokeWidth="2">
           <path d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
        </svg>
      )
    }
  ];

  // VISUALS - Only show when tab is active
  const renderVisual = (activeTab: number) => {
    switch(activeTab) {
      case 0: // Proactive Engagement
        return (
          <div className="viz-container viz-proactive active">
            <div className="viz-overlay">
                <div className="viz-visitor-pulse"></div>
                <div className="viz-visitor-card">
                    <div className="viz-visitor-avatar">👤</div>
                    <div className="viz-visitor-text">
                        <div className="viz-visitor-line l1"></div>
                        <div className="viz-visitor-line l2"></div>
                    </div>
                </div>
                <div className="viz-ai-bubble">
                    <div className="viz-ai-greeting">Hi! 👋</div>
                    <div className="viz-ai-typing"><TypingDots /></div>
                </div>
            </div>
            <div className="viz-caption">Visitors are greeted instantly</div>
          </div>
        );
      
      case 1: // Smart Qualify - FIXED: Premium professional icons
        return (
          <div className="viz-container viz-qualify active">
            <div className="viz-flow-steps">
                <div className="viz-step">
                    {/* PREMIUM: Intent Detected Icon - Crown/Eye */}
                    <div className="viz-step-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
                            <path d="M2 12L12 2l10 10" />
                            <path d="M12 2v20M2 12h20" />
                            <circle cx="12" cy="12" r="6" />
                        </svg>
                    </div>
                    <div className="viz-step-text">Intent detected</div>
                </div>
                <div className="viz-step-arrow">→</div>
                <div className="viz-step">
                    {/* PREMIUM: Smart Questions Icon - Microphone/Communication */}
                    <div className="viz-step-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
                            <path d="M12 3a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" />
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                            <line x1="12" y1="19" x2="12" y2="23" />
                            <line x1="8" y1="23" x2="16" y2="23" />
                        </svg>
                    </div>
                    <div className="viz-step-text">Smart questions</div>
                </div>
                <div className="viz-step-arrow">→</div>
                <div className="viz-step">
                    {/* PREMIUM: Demo Booked Icon - Star/Calendar */}
                    <div className="viz-step-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                            <circle cx="12" cy="12" r="5" />
                            <path d="M12 17l-1 4h2l-1-4" />
                        </svg>
                    </div>
                    <div className="viz-step-text">Demo booked</div>
                </div>
            </div>
            <div className="viz-qualify-result">
                <div className="viz-result-check">✓</div>
                <div className="viz-result-text">Qualified lead in <span>30s</span></div>
            </div>
          </div>
        );
      
      case 2: // Handover - FIXED: Uses your local AI logo
        return (
          <div className="viz-container viz-handover active">
            <div className="viz-transfer-lines">
                <div className="viz-transfer-line"></div>
                <div className="viz-transfer-point"></div>
            </div>
            <div className="viz-transfer-icons">
                <div className="viz-icon-wrapper">
                    {/* YOUR AI LOGO FILE */}
                    <img 
                      src="/White_logo_minimized.svg" 
                      alt="AI" 
                      className="viz-icon ai" 
                      style={{width: '60px', height: '60px', objectFit: 'contain'}} 
                    />
                    <div className="viz-icon-label">AI</div>
                </div>
                <div className="viz-transfer-arrow">→</div>
                <div className="viz-icon-wrapper">
                    <div className="viz-icon human" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                            <circle cx="12" cy="7" r="4" />
                        </svg>
                    </div>
                    <div className="viz-icon-label">Rep</div>
                </div>
            </div>
            <div className="viz-history">
                <div className="viz-history-item"></div>
                <div className="viz-history-item"></div>
                <div className="viz-history-item"></div>
                <div className="viz-history-label">Full Context</div>
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  return (
    <section id="features" className="features_section">
       <div className="features_container">
          <div className="features-header reveal-on-scroll">
             <h2>Capture. Qualify. Unify.</h2>
             <p>Proactive AI that turns visitors into qualified pipeline.</p>
          </div>
          <div className="features-tabs_component reveal-on-scroll">
             <div className="tabs-nav">
                {tabs.map((t, i) => (
                  <button 
                    key={t.id} 
                    className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    <div className="tab-icon">{t.icon(activeTab === t.id)}</div>
                    <div className="tab-text">
                       <div className="tab-title">{t.title}</div>
                       <div className="tab-desc">{t.desc}</div>
                    </div>
                  </button>
                ))}
             </div>
             <div className="tab-visual-wrapper tab-panel-wrapper">
                {renderVisual(activeTab)}
             </div>
          </div>
       </div>
    </section>
  );
};

// Enhanced Animated Live Dashboard
const LiveDashboard = () => {
  const [activeScenario, setActiveScenario] = useState<'sales' | 'support'>('sales');
  const [messages, setMessages] = useState<any[]>([]);
  const [teamStatus, setTeamStatus] = useState('Adealo AI');
  const [isTyping, setIsTyping] = useState(false);
  const chatStreamRef = useRef<HTMLDivElement>(null);

  // Define unique scenarios
  const scenarios = {
    sales: [
      { role: 'visitor', text: 'Does the Enterprise plan include SSO?' },
      { role: 'ai', text: 'Yes, SAML SSO is included in Enterprise, along with audit logs and dedicated success manager.' },
      { role: 'visitor', text: 'Great. We have 500+ employees so security is key.' },
      { role: 'system-note', text: 'Enterprise Intent Detected\nCompany Size: 500+\nAction: Route to Sales' },
      { role: 'system-event', text: 'Sarah @ Sales joined' },
      { role: 'sales', text: 'Hi there! Sarah from Sales. I can set up a custom quote for your 500 seats. Are you free Tuesday?' }
    ],
    support: [
      { role: 'visitor', text: 'My webhook isn’t firing on the "user.created" event.' },
      { role: 'ai', text: 'I can help. Have you checked the "Events" log in your dashboard to see if it failed?' },
      { role: 'visitor', text: 'Yeah, it says "500 Internal Server Error".' },
      { role: 'system-note', text: 'Technical Issue Identified\nError: 500 Series\nAction: Route to Engineering Support' },
      { role: 'system-event', text: 'Alex @ Eng joined' },
      { role: 'support', text: 'Hey, Alex here. I’m looking at the logs. It seems like a payload format issue. One sec.' }
    ]
  };

  useEffect(() => {
    let isMounted = true;
    let currentStep = 0;
    const currentScenarioData = scenarios[activeScenario];
    
    // Reset state at start of scenario
    setMessages([currentScenarioData[0]]);
    setTeamStatus('Adealo AI');
    
    const scrollToBottom = () => {
        if (chatStreamRef.current) {
          setTimeout(() => {
            if (chatStreamRef.current) {
              chatStreamRef.current.scrollTop = chatStreamRef.current.scrollHeight;
            }
          }, 50);
        }
    };

    const processStep = () => {
        if (!isMounted) return;
        
        // If we are done with scenario
        if (currentStep >= currentScenarioData.length - 1) {
             setTimeout(() => {
                 if (!isMounted) return;
                 // Toggle scenario
                 setActiveScenario(prev => prev === 'sales' ? 'support' : 'sales');
             }, 6000); // Pause before restart
             return;
        }

        currentStep++;
        const msg = currentScenarioData[currentStep];
        const isAgent = ['ai', 'sales', 'support'].includes(msg.role);
        
        // Slowing down for "premium" feel
        const typingDelay = isAgent ? (msg.text.length * 35 + 1400) : 1500; 
        const preTypingDelay = 1200; 

        if (isAgent) {
            setTimeout(() => {
                if (!isMounted) return;
                setIsTyping(true);
                scrollToBottom(); // Ensure typing indicator pushes scroll
                
                setTimeout(() => {
                    if (!isMounted) return;
                    setIsTyping(false);
                    setMessages(prev => [...prev, msg]);
                    
                    if (msg.role === 'sales') setTeamStatus('Sarah @ Sales');
                    if (msg.role === 'support') setTeamStatus('Alex @ Eng');
                    
                    scrollToBottom();
                    processStep();
                }, typingDelay);
            }, preTypingDelay);
        } else {
            // Visitor or System event
            setTimeout(() => {
               if (!isMounted) return;
               setMessages(prev => [...prev, msg]);
               
               if (msg.role === 'system-event') {
                   if (msg.text.includes('Sales')) setTeamStatus('Sarah joined');
                   if (msg.text.includes('Eng')) setTeamStatus('Alex joined');
               }
               
               scrollToBottom();
               processStep();
            }, isAgent ? 0 : 2500); // Longer delay for visitor response
        }
    };

    // Kick off after initial message
    setTimeout(processStep, 2000);

    return () => { isMounted = false; };
  }, [activeScenario]);

  return (
    <div className="live-dashboard-bg">
      <div className="dash-nav-rail">
        <div className="dash-icon active"></div>
        <div className="dash-icon"></div>
        <div className="dash-icon"></div>
        <div className="dash-icon bottom"></div>
      </div>

      <div className="dash-list-col">
        <div className="dash-search-bar"></div>
        <div className="dash-thread-item active">
          <div className="dt-avatar bg-1">V</div>
          <div className="dt-lines">
            <div className="dt-l1"></div>
            <div className="dt-l2"></div>
          </div>
        </div>
        <div className="dash-thread-item i2">
          <div className="dt-avatar bg-2">SI</div>
          <div className="dt-lines">
            <div className="dt-l1"></div>
            <div className="dt-l2"></div>
          </div>
        </div>
        <div className="dash-thread-item i3">
          <div className="dt-avatar bg-3">GS</div>
          <div className="dt-lines">
            <div className="dt-l1"></div>
            <div className="dt-l2"></div>
          </div>
        </div>
      </div>

      <div className="dash-chat-col">
        <div className="dash-chat-header">
          <div className="flex-center gap-2">
            <div className="dc-title">Visitor #3332</div>
            <div className="scenario-label" style={{fontSize: '11px', opacity: 0.6, fontWeight: 500, textTransform: 'none', letterSpacing: '0'}}>{teamStatus}</div>
          </div>
          <div className="dc-actions">
            <div className="dc-btn"></div>
            <div className="dc-btn primary"></div>
          </div>
        </div>

        <div className="dash-chat-stream" ref={chatStreamRef}>
          {messages.map((m, i) => {
            if (m.role === 'system-event') {
              return (
                <div key={i} className="system-event-message">
                  <span>{m.text}</span>
                </div>
              );
            }
            if (m.role === 'system-note') {
              return (
                <div key={i} className="chat-bubble-container system">
                  <div className="system-note">
                    <div className="note-label">AI Insight</div>
                    <div className="system-note-content">
                      {m.text.split('\n').map((line: string, idx: number) => (
                        <div key={idx}>{line || <br />}</div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div key={i} className={`chat-bubble-container ${m.role === 'visitor' ? 'user' : 'agent'}`}>
                <div className={`chat-bubble ${m.role === 'visitor' ? 'user' : m.role}`}>
                  {m.text.split('\n').map((line: string, idx: number) => (
                    <div key={idx}>{line || <br />}</div>
                  ))}
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="chat-bubble-container agent">
              <div className="chat-bubble agent" style={{ padding: '12px 18px' }}>
                <TypingDots />
              </div>
            </div>
          )}
        </div>

        <div className="dash-composer">
          <div className="dc-input"></div>
          <div className="dc-send"></div>
        </div>
      </div>

      <div className="dash-info-col">
        <div className="di-section s1"></div>
        <div className="di-section s2"></div>
        <div className="di-section s3"></div>
      </div>
    </div>
  );
};

const CommandCenterSection = () => (
  <section id="dashboard" className="section section-dark section-dashboard">
    <div className="container">
      <div className="center mb-60 reveal-on-scroll">
        <h2 className="dashboard-hero-title">Unified inbox for<br />revenue teams.</h2>
        <p className="lead-text max-w-600 center-x text-subtle">
          Adealo brings sales and support into a single workspace so nothing slips through the cracks.
        </p>
      </div>

      <div className="dashboard-visual-container reveal-on-scroll">
        <div className="browser-frame safari-style">
          <div className="safari-header">
            <div className="safari-controls">
              <span className="s-dot close"></span>
              <span className="s-dot min"></span>
              <span className="s-dot max"></span>
            </div>
            <div className="safari-url-bar">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" style={{color: '#999'}}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15v-2h2v2h-2zm0-10v6h2V7h-2z"/></svg>
              <span>adealo.com/inbox</span>
            </div>
            <div className="safari-right"></div>
          </div>
          
          <div className="video-placeholder">
             <LiveDashboard />
          </div>
        </div>
        <div className="glow-dashboard" />
      </div>
    </div>
  </section>
);

// NEW: Premium Outcomes Section - TOP TABS, LEFT TEXT, RIGHT ANIMATION (WIDER)
const OutcomesSection = () => {
    const [activeOutcome, setActiveOutcome] = useState(0);

    const outcomes = [
        {
            id: 0,
            title: "For Sales Teams",
            icon: "⚡️",
            headline: "Turn intent into booked demos",
            subhead: "AI qualifies visitors in real time and schedules meetings instantly.",
            metric: "38%",
            metricLabel: "More demos",
            visual: "calendar",
            cta: "See how →"
        },
        {
            id: 1,
            title: "For Support",
            icon: "🛡",
            headline: "Tickets deflected",
            subhead: "Resolve common questions instantly and route complex issues with full context.",
            metric: "43%",
            metricLabel: "Tickets deflected",
            visual: "ticket",
            cta: "See how →"
        },
        {
            id: 2,
            title: "For Revenue Ops",
            icon: "🔗",
            headline: "Conversation continuity.",
            subhead: "Every interaction logged, traced, and unified across sales and support.",
            metric: "100%",
            metricLabel: "Context retained",
            visual: "handoff",
            cta: "See how →"
        }
    ];

    // Visuals for each outcome
    const renderVisual = (type: string) => {
        if (type === 'calendar') {
            return (
                <div className="outcome-visual calendar">
                    <div className="outcome-cal-frame">
                        <div className="outcome-cal-header">
                            <div className="outcome-cal-dots">
                                <span></span><span></span><span></span>
                            </div>
                            <div className="outcome-cal-date">MON</div>
                        </div>
                        <div className="outcome-cal-body">
                            <div className="outcome-cal-slot booked">
                                <div className="outcome-cal-time">10:00 AM</div>
                                <div className="outcome-cal-tag">Demo booked</div>
                            </div>
                            <div className="outcome-cal-slot free">
                                <div className="outcome-cal-time">11:00 AM</div>
                            </div>
                            <div className="outcome-cal-slot booked">
                                <div className="outcome-cal-time">2:00 PM</div>
                                <div className="outcome-cal-tag">Demo booked</div>
                            </div>
                        </div>
                    </div>
                    <div className="outcome-cal-check">✓</div>
                </div>
            );
        } else if (type === 'ticket') {
            return (
                <div className="outcome-visual ticket">
                    <div className="outcome-ticket-stack">
                        <div className="outcome-ticket-card resolved">
                            <div className="outcome-ticket-icon">✓</div>
                            <div className="outcome-ticket-text">Where is my API key?</div>
                        </div>
                        <div className="outcome-ticket-card resolved">
                            <div className="outcome-ticket-icon">✓</div>
                            <div className="outcome-ticket-text">How to upgrade plan?</div>
                        </div>
                        <div className="outcome-ticket-card active">
                            <div className="outcome-ticket-icon">•</div>
                            <div className="outcome-ticket-text">Webhook 403 error</div>
                        </div>
                    </div>
                    <div className="outcome-ticket-ai">
                        <img src="/White_logo_minimized.svg" alt="AI" className="outcome-ticket-ai-icon" style={{width: '24px', height: '24px'}} />
                        <div className="outcome-ticket-ai-text">AI Resolved 52% of tickets</div>
                    </div>
                </div>
            );
        } else {
            return (
                <div className="outcome-visual handoff">
                    <div className="outcome-handoff-container">
                        <div className="outcome-handoff-line"></div>
                        <div className="outcome-handoff-points">
                            <div className="outcome-handoff-point ai"></div>
                            <div className="outcome-handoff-point transfer"></div>
                            <div className="outcome-handoff-point human"></div>
                        </div>
                        <div className="outcome-handoff-context">
                            <div className="outcome-context-bar"></div>
                            <div className="outcome-context-bar"></div>
                            <div className="outcome-context-bar"></div>
                        </div>
                    </div>
                </div>
            );
        }
    };

    return (
        <section id="product" className="section section-outcomes section-dark">
            <div className="container">
                <div className="outcomes-header reveal-on-scroll">
                  <h2>Real results for revenue teams</h2>
                </div>
                
                <div className="outcomes-container reveal-on-scroll">
                    {/* TOP TABS */}
                    <div className="outcomes-tabs">
                        {outcomes.map((outcome, i) => (
                            <button 
                                key={i}
                                className={`outcomes-tab-item ${activeOutcome === i ? 'active' : ''}`}
                                onClick={() => setActiveOutcome(i)}
                            >
                                <span className="outcomes-tab-icon">{outcome.icon}</span>
                                <span className="outcomes-tab-title">{outcome.title}</span>
                            </button>
                        ))}
                    </div>
                    
                    {/* CONTENT - TEXT LEFT, ANIMATION RIGHT (WIDER) */}
                    <div className="outcomes-content-wrapper">
                        <div className="outcomes-content">
                            {/* LEFT SIDE - TEXT */}
                            <div className="outcomes-details">
                                <div className="outcomes-metric">
                                    <span className="outcomes-metric-value">{outcomes[activeOutcome].metric}</span>
                                    <span className="outcomes-metric-label">{outcomes[activeOutcome].metricLabel}</span>
                                </div>
                                <h3 className="outcomes-headline">{outcomes[activeOutcome].headline}</h3>
                                <p className="outcomes-subhead">{outcomes[activeOutcome].subhead}</p>
                                <a href="/signup" className="outcomes-cta">{outcomes[activeOutcome].cta}</a>
                            </div>
                            
                            {/* RIGHT SIDE - ANIMATION */}
                            <div className="outcomes-visual-wrapper">
                                <div className="outcomes-visual-content">
                                    {renderVisual(outcomes[activeOutcome].visual)}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

// NEW: Professional Integrations Section - FIXED: REMOVED NAMES, BIGGER LOGOS
const IntegrationsSection = () => {
    // Integration logos as SVG files
    const integrationLogos = [
        { name: "HubSpot", file: "HubSpot.svg" },
        { name: "Slack", file: "Slack.svg" },
        { name: "Gmail", file: "Gmail.svg" },
        { name: "Microsoft", file: "Microsoft.svg" },
        { name: "Calendly", file: "Calendly.svg" }
    ];

    return (
        <section id="integrations" className="section section-integrations">
            <div className="container center">
                <h2 className="mb-40 reveal-on-scroll">Native integrations</h2>
                <div className="integrations-grid max-w-1000 center-x reveal-on-scroll">
                    {integrationLogos.map((logo, i) => (
                        <div
                            key={logo.name}
                            className="integration-item"
                            style={{ animationDelay: `${i * 0.1}s` }}
                        >
                            <div className="integration-logo-wrapper">
                                <img
                                    src={`/assets/${logo.file}`}
                                    alt={`${logo.name} logo`}
                                    className="integration-logo-svg"
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
};

// Enhanced FAQ Section - Modern 2026
const FAQSection = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  
  const faqs = [
    { q: "How fast can I get Adealo live?", a: "Minutes. Add one line of code, connect your calendar, and you're live." },
    { q: "Does it book meetings directly into my calendar?", a: "Yes. Native Google Calendar and Outlook sync—no back-and-forth." },
    { q: "What happens when a human is needed?", a: "Adealo hands off instantly to your team with full conversation context." },
    { q: "Why not just use live chat or ticketing tools?", a: "They require humans to be online. Adealo is proactive and always on." },
    { q: "How does this help my team?", a: "Adealo handles repetitive conversations so your team focuses on high-value work." },
  ];

  return (
    <section className="section section-faq">
      <div className="container">
        <div className="center mb-60 reveal-on-scroll">
          <h2>Common questions</h2>
        </div>
        <div className="faq-list max-w-800 center-x reveal-on-scroll">
          {faqs.map((f, i) => (
            <div 
              key={i} 
              className={`faq-item card ${openIndex === i ? 'open' : ''}`} 
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
            >
              <div className="faq-question">
                <span className="faq-q-text">{f.q}</span>
                <span className="faq-icon-wrapper">
                  <span className="faq-icon">{openIndex === i ? '−' : '+'}</span>
                </span>
              </div>
              <div className="faq-answer-wrapper">
                <div className="faq-answer-inner">
                  {f.a}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

// Enhanced Pricing Section - Modern 2026
const Pricing = () => {
    const [annual, setAnnual] = useState(true);

    return (
      <div className="pricing_section" id="pricing">
         <div className="pricing-header reveal-on-scroll">
            <h2>Pricing that scales</h2>
            <div className="pricing-toggle-wrapper">
                <span className={`toggle-label ${!annual ? 'active' : ''}`}>Monthly</span>
                <button 
                    className={`toggle-switch ${annual ? 'on' : 'off'}`} 
                    onClick={() => setAnnual(!annual)}
                    aria-label="Toggle annual billing"
                >
                    <div className="toggle-thumb"></div>
                </button>
                <span className={`toggle-label ${annual ? 'active' : ''}`}>
                    Yearly <span className="discount-badge">Best value</span>
                </span>
            </div>
         </div>
         <div className="pricing-grid reveal-on-scroll">
            <div className="pricing-card">
               <div className="p-plan">Starter</div>
               <div className="p-price">$0<span>/mo</span></div>
               <p className="p-desc">Perfect for small sites testing the waters.</p>
               <ul className="p-features">
                  <li className="feature-item">Up to 500 visitors/mo</li>
                  <li className="feature-item">Basic Chatbot</li>
                  <li className="feature-item">Email Support</li>
               </ul>
               <a href="/signup" className="btn-outline-dark">Get started</a>
            </div>
            <div className="pricing-card popular">
               <div className="popular-badge">Most Popular</div>
               <div className="p-plan">Growth</div>
               <div className="p-price">${annual ? '63' : '79'}<span>/mo</span></div>
               <p className="p-desc">For growing teams needing automation.</p>
               <ul className="p-features">
                  <li className="feature-item highlight">Up to 10,000 visitors/mo</li>
                  <li className="feature-item">Advanced Qualification</li>
                  <li className="feature-item">Calendar Integration</li>
                  <li className="feature-item">Slack Alerts</li>
               </ul>
               <a href="/signup" className="btn-primary-glow">Get started</a>
            </div>
            <div className="pricing-card">
               <div className="p-plan">Enterprise</div>
               <div className="p-price">Custom</div>
               <p className="p-desc">For organizations requiring advanced security and control.</p>
               <ul className="p-features">
                  <li className="feature-item">Unlimited visitors</li>
                  <li className="feature-item">Dedicated Success Manager</li>
                  <li className="feature-item">Custom AI Training</li>
                  <li className="feature-item">SSO & Audit Logs</li>
               </ul>
               <a href="/contact" className="btn-outline-dark">Contact Sales</a>
            </div>
         </div>
      </div>
    );
};

const CTASection = () => {
    return (
        <section className="section section-cta-white">
            <div className="container-fluid-cta reveal-on-scroll">
                <div className="cta-glass-box">
                    <div className="cta-inner-glow"></div>
                    <div className="cta-content-wrapper">
                        <div className="cta-text">
                            <h2>Turn traffic into pipeline.</h2>
                            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '18px', marginTop: '8px' }}>Start free — no card needed.</p>
                        </div>
                        <div className="cta-buttons">
                            <a href="/signup" className="button is-white btn-xl">Get Started Now</a>
                        </div>
                        <div className="trust-text" style={{ color: 'rgba(255,255,255,0.5)', marginTop: '16px', fontSize: '14px' }}>
                            14-day trial · Cancel anytime
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

const Footer = () => (
  <footer className="footer_component">
    <div className="footer-content">
       <div className="f-col brand">
          <Logo size={24} dark={true} />
          <p>© 2026 Adealo</p>
       </div>
       <div className="f-col">
          <h4>Product</h4>
          <a href="#features">Features</a>
          <a href="#integrations">Integrations</a>
          <a href="#pricing">Pricing</a>
       </div>
       <div className="f-col">
          <h4>Comparisons</h4>
          <a href="/pricing">vs Intercom</a>
          <a href="/pricing">vs Drift</a>
          <a href="/pricing">vs Zendesk</a>
       </div>
       <div className="f-col">
          <h4>Company</h4>
          <a href="#product">About</a>
          <a href="/contact">Careers</a>
          <a href="/contact">Contact</a>
       </div>
    </div>
    <div className="footer-bottom-row">
       <div className="legal-group">
          <a href="/privacy.html">Privacy</a>
          <a href="/terms.html">Terms</a>
          <a href="/dpa.html">DPA</a>
       </div>
    </div>
  </footer>
);

const App = () => {
  // Scroll Reveal Observer
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, { threshold: 0.1 });

    const elements = document.querySelectorAll('.reveal-on-scroll');
    elements.forEach(el => observer.observe(el));

    return () => elements.forEach(el => observer.unobserve(el));
  }, []);

  return (
    <div className="app-shell">
      <SEOHead />
      <Navbar />
      <main>
        <Hero />
        <OutcomesSection />
        <FeatureTabs />
        <CommandCenterSection />
        <IntegrationsSection />
        <FAQSection />
        <Pricing />
        <CTASection />
      </main>
      <Footer />
      <style>{`
        @font-face {
          font-family: 'Mona Sans';
          src: url('Mona-Sans.woff2') format('woff2'),
               url('Mona-Sans.ttf') format('truetype');
          font-weight: normal;
          font-style: normal;
          font-display: swap;
        }

        :root {
          /* CORE THEME - CLEAN 2026 */
          --gray: #f8fafc;
          --bg: #ffffff;
          --bg-dark: #0f172a;
          --text: #0f172a;
          --text-dark: #f1f5f9;
          
          /* UPDATED BLUE */
          --primary: #2563eb;
          --primary-dark: #1d4ed8;
          
          /* GRADIENT ACCENTS */
          --gradient-primary: linear-gradient(135deg, #2563eb 0%, #60a5fa 100%);
          --gradient-dark: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
          
          /* COLORS */
          --accent: #2563eb; 
          --accent-dark: #1d4ed8;
          --blue-light: #60a5fa;
          --slate-900: #0F172A;
          --slate-50: #F8FAFC;
          --border: #e2e8f0;
          --muted: #64748b;
          --success: #10b981;
          
          /* SHADOWS */
          --shadow-elite: 0 25px 50px -12px rgba(37, 99, 235, 0.4);
          --shadow-soft: 0 10px 30px -5px rgba(0,0,0,0.15);
          
          /* RADIUS */
          --radius: 16px;
          --radius-sm: 8px;
          --radius-lg: 24px;
          
          /* FONT */
          --font: 'Mona Sans', 'Inter', system-ui, sans-serif;
          
          /* ANIMATION CURVES */
          --ease-elite: cubic-bezier(0.16, 1, 0.3, 1);
          --ease-elastic: cubic-bezier(0.68, -0.55, 0.265, 1.55);
        }
        
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }
        body {
          background-color: var(--gray);
          color: var(--text);
          font-family: var(--font);
          line-height: 1.7;
          overflow-x: hidden;
          -webkit-font-smoothing: antialiased;
        }
        
        /* --- UTILS --- */
        .container { max-width: 1140px; margin: 0 auto; padding: 0 24px; }
        .center { text-align: center; }
        .center-x { margin-left: auto; margin-right: auto; }
        .max-w-600 { max-width: 600px; }
        .max-w-800 { max-width: 800px; }
        .max-w-1000 { max-width: 1000px; }
        .mb-40 { margin-bottom: 40px; }
        .mb-60 { margin-bottom: 60px; }
        .gap-2 { gap: 8px; }
        .flex-center { display: flex; align-items: center; }
        .lead-text { font-size: 20px; line-height: 1.5; }
        
        /* --- ANIMATIONS & REVEAL - PREMIUM --- */
        .reveal-on-scroll { 
          opacity: 0; 
          transform: translateY(30px) scale(0.99);
          transition: all 0.8s cubic-bezier(0.22, 0.61, 0.36, 1);
          will-change: transform, opacity;
        }
        .reveal-on-scroll.visible { 
          opacity: 1; 
          transform: translateY(0) scale(1); 
        }

        /* --- HEADER - FIXED --- */
        .navbar_component { 
          position: fixed; 
          top: 0; 
          left: 0; 
          width: 100%; 
          z-index: 2000; 
          padding: 18px 0; 
          transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1);
          background: transparent;
        }
        .navbar_component.scrolled {
          background: rgba(255,255,255,0.95);
          backdrop-filter: blur(20px);
          padding: 10px 0;
          border-bottom: 1px solid rgba(0,0,0,0.05);
          box-shadow: 0 4px 20px rgba(0,0,0,0.05);
        }
        .navbar_component:not(.scrolled) .nav-link-wrapper {
            background: rgba(255,255,255,0.9);
            padding: 8px 20px;
            border-radius: 99px;
            border: 1px solid rgba(0,0,0,0.05);
        }
        .navbar_component.scrolled .nav-link-wrapper {
            background: transparent;
            padding: 0;
            border-radius: 0;
            border: none;
        }
        .navbar_container { width: 100%; max-width: 1200px; padding: 0 24px; display: flex; align-items: center; margin: 0 auto; }
        .navbar-content { width: 100%; display: flex; justify-content: space-between; align-items: center; position: relative; }
        
        /* Logo */
        .logo-wrapper { position: relative; z-index: 10; }
        .navbar_logo-link { display: flex; align-items: center; text-decoration: none; }
        
        /* Desktop Navigation */
        .navbar-links.desktop-only { 
          position: absolute; 
          left: 50%; 
          transform: translateX(-50%); 
          display: flex; 
          z-index: 5;
        }
        .nav-link-wrapper { 
          display: flex; 
          gap: 30px; 
          background: rgba(255,255,255,0.9); 
          padding: 8px 20px; 
          border-radius: 99px;
          border: 1px solid rgba(0,0,0,0.05);
        }
        .navbar-link { 
          color: #475569; 
          text-decoration: none; 
          padding: 8px 12px; 
          font-weight: 600; 
          font-size: 15px; 
          transition: all 0.3s var(--ease-elite); 
          position: relative;
          white-space: nowrap;
        }
        .navbar-link::after {
          content: '';
          position: absolute;
          bottom: 0;
          left: 50%;
          width: 0;
          height: 2px;
          background: var(--primary);
          transition: all 0.3s var(--ease-elite);
          transform: translateX(-50%);
        }
        .navbar-link:hover { color: #0f172a; }
        .navbar-link:hover::after { width: 100%; }
        
        /* Desktop CTA Button */
        .navbar_button-wrapper { 
          display: flex; 
          align-items: center; 
          gap: 16px;
        }
        .btn-nav-primary { 
          background: var(--gradient-primary); 
          color: #fff; 
          padding: 12px 18px; 
          border-radius: 12px; 
          font-weight: 700; 
          font-size: 14px; 
          text-decoration: none; 
          display: inline-block; 
          transition: all 0.3s var(--ease-elite); 
          box-shadow: 0 4px 15px rgba(37,99,235,0.3);
        }
        .btn-nav-primary:hover { 
          transform: translateY(-2px); 
          box-shadow: 0 8px 25px rgba(37,99,235,0.4);
        }
        
        /* Mobile Menu Button */
        .navbar_menu-button { 
          display: none; 
          cursor: pointer; 
          flex-direction: column; 
          justify-content: center; 
          width: 36px; 
          height: 36px; 
          gap: 6px; 
          z-index: 10;
        }
        .menu-icon_line-top, .menu-icon_line-middle, .menu-icon_line-bottom { 
          height: 2px; 
          background: #0f172a; 
          width: 100%; 
          border-radius: 2px; 
          transition: all 0.3s; 
        }
        .navbar_component.scrolled .menu-icon_line-top,
        .navbar_component.scrolled .menu-icon_line-middle,
        .navbar_component.scrolled .menu-icon_line-bottom {
            background: #0f172a;
        }

        /* Mobile Menu Dropdown */
        .mobile-menu-dropdown { 
          position: fixed; 
          top: 72px; 
          right: 24px; 
          width: 280px; 
          background: #fff; 
          padding: 24px; 
          border-radius: 20px; 
          box-shadow: 0 20px 60px rgba(0,0,0,0.15); 
          display: flex; 
          flex-direction: column; 
          gap: 16px; 
          z-index: 1999; 
          transform: translateY(-20px);
          opacity: 0;
          animation: slideDown 0.4s forwards;
        }
        @keyframes slideDown {
          to { transform: translateY(0); opacity: 1; }
        }
        .mobile-menu-dropdown a { 
          text-decoration: none; 
          color: #333; 
          font-weight: 600; 
          font-size: 16px; 
          transition: color 0.2s;
          padding: 8px 0;
        }
        .mobile-menu-dropdown a:hover { color: var(--primary); }
        .mobile-cta-group { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
        .btn-wide { width: 100%; text-align: center; }

        /* --- HERO SECTION - CLEAN --- */
        .hero_section {
          padding: 144px 0 80px;
          overflow: hidden;
          background: 
            radial-gradient(circle at 10% 20%, rgba(37,99,235,0.05) 0%, transparent 40%),
            radial-gradient(circle at 90% 80%, rgba(37,99,235,0.03) 0%, transparent 40%),
            url('data:image/svg+xml,%3Csvg width="60" height="60" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg"%3E%3Cg fill="none" fill-rule="evenodd"%3E%3Cg fill="%23e2e8f0" fill-opacity="0.2"%3E%3Cpath d="M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z"/%3E%3C/g%3E%3C/g%3E%3C/svg%3E');
        }
        .hero_container { max-width: 1200px; margin: 0 auto; padding: 0 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 64px; align-items: center; }
        .hero_content { z-index: 2; }
        
        .heading-style-h1 { 
          font-size: clamp(48px, 6vw, 80px); 
          line-height: 1.05; 
          margin-bottom: 28px; 
          letter-spacing: -0.03em;
          font-weight: 900; 
          color: #000;
          background: linear-gradient(180deg, #0f172a 30%, #334155 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        
        .hero_content p { font-size: 22px; color: #475569; margin-bottom: 24px; max-width: 520px; line-height: 1.5; font-weight: 500; }
        .highlight-text { color: var(--primary); }
        .hero-badge { 
          display: inline-flex; 
          align-items: center; 
          gap: 10px; 
          background: rgba(37, 99, 235, 0.1); 
          color: var(--primary); 
          font-size: 14px; 
          font-weight: 700; 
          padding: 8px 16px; 
          border-radius: 99px; 
          margin-bottom: 28px;
          border: 1px solid rgba(37, 99, 235, 0.2);
        }
        .pulse-dot { 
          width: 10px; 
          height: 10px; 
          background: var(--primary); 
          border-radius: 50%; 
          box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.7); 
          animation: pulse 2s infinite; 
        }
        
        .hero-cta-group { display: flex; gap: 16px; flex-wrap: wrap; }
        .btn-primary { 
          background: var(--gradient-primary); 
          color: #fff; 
          padding: 16px 32px; 
          border-radius: 14px; 
          font-weight: 800; 
          text-decoration: none; 
          display: inline-block; 
          transition: all 0.3s var(--ease-elite); 
          box-shadow: 0 8px 25px rgba(37,99,235,0.35);
          font-size: 18px;
        }
        .btn-primary:hover { 
          transform: translateY(-3px) scale(1.02); 
          box-shadow: 0 15px 40px rgba(37, 99, 235, 0.45);
        }
        .btn-primary.large { 
          padding: 20px 40px; 
          font-size: 18px; 
          border-radius: 16px; 
        }
        .btn-secondary { 
          background: rgba(255,255,255,0.9); 
          color: var(--slate-900); 
          border: 1px solid #CBD5E1; 
          padding: 16px 32px; 
          border-radius: 14px; 
          font-weight: 700; 
          text-decoration: none; 
          display: inline-block; 
          backdrop-filter: blur(10px);
        }
        .btn-secondary:hover { 
          background: rgba(255,255,255,1); 
          border-color: #94A3B8; 
          transform: translateY(-2px);
          box-shadow: 0 10px 25px rgba(0,0,0,0.1);
        }
        .btn-secondary.large { padding: 20px 40px; font-size: 18px; border-radius: 16px; }
        
        .setup-assurance {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-top: 12px;
          font-size: 14px;
          color: #475569;
          font-weight: 600;
        }

        .chat-perspective-wrapper { 
          perspective: 1200px; 
          transform-style: preserve-3d; 
          position: relative;
          transition: transform 0.1s linear;
          transform: translateY(-16px);
        }

        /* CHAT DEMO WIDGET CSS - CLEAN */
        .demo-visual-wrapper { 
          display: flex; 
          flex-direction: column; 
          align-items: center; 
          width: 100%; 
          transform: rotateY(-6deg) rotateX(3deg) translateZ(0); 
          transition: transform 0.8s var(--ease-elite); 
          position: relative;
          filter: drop-shadow(0 40px 80px rgba(37,99,243,0.3));
        }
        .demo-visual-wrapper:hover { 
          transform: rotateY(0deg) rotateX(0deg) translateZ(20px) translateY(-26px);
          filter: drop-shadow(0 60px 100px rgba(37,99,243,0.4));
        }
        
        .chat-widget-mock { 
          width: 100%; 
          max-width: 420px; 
          height: 540px; 
          display: flex; 
          flex-direction: column; 
          overflow: hidden; 
          border-radius: 24px;
          background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); 
          box-shadow: var(--shadow-elite); 
          z-index: 5;
          border: 1px solid rgba(255,255,255,0.1);
          position: relative;
        }
        .chat-widget-mock::before {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(135deg, rgba(37,99,235,0.1) 0%, transparent 60%);
          pointer-events: none;
          border-radius: 24px;
        }
        .widget-header { 
           padding: 18px 24px; 
           background: rgba(255,255,255,0.05); 
           display: flex; 
           justify-content: space-between; 
           align-items: center; 
           border-bottom: 1px solid rgba(255,255,255,0.1); 
           transition: background 0.3s;
           position: relative;
           z-index: 2;
        }
        .widget-header.header-human { 
          background: linear-gradient(90deg, #10b981 0%, #059669 100%); 
          border-bottom: 1px solid rgba(16,185,129,0.3);
        }
        .avatar-human { 
          width: 26px; 
          height: 26px; 
          background: #fff; 
          color: #10b981; 
          border-radius: 50%; 
          font-size: 13px; 
          font-weight: 900; 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          box-shadow: 0 4px 10px rgba(0,0,0,0.2);
        }
        .agent-meta { display: flex; flex-direction: column; }
        .scenario-label { 
          font-size: 11px; 
          color: rgba(255,255,255,0.6); 
          text-transform: uppercase; 
          letter-spacing: 0.1em; 
          font-weight: 700; 
          margin-top: 4px; 
        }

        .chat-body { 
          flex: 1; 
          padding: 22px; 
          overflow-y: auto; 
          display: flex; 
          flex-direction: column; 
          gap: 14px; 
          background: rgba(15,23,42,0.85);
          position: relative;
          z-index: 1;
          scroll-behavior: smooth;
          -webkit-overflow-scrolling: touch;
        }
        .chat-body::-webkit-scrollbar { 
          width: 4px; 
          border-radius: 2px;
        }
        .chat-body::-webkit-scrollbar-thumb { 
          background: rgba(255,255,255,0.2); 
          border-radius: 2px; 
        }
        .chat-body::-webkit-scrollbar-thumb:hover { 
          background: rgba(255,255,255,0.3); 
        }
        
        .chat-bubble-container { 
          width: 100%; 
          display: flex; 
          flex-direction: column; 
          opacity: 0; 
          animation: messageSlideIn 0.3s ease-out forwards;
        }
        
        @keyframes messageSlideIn {
          from {
            opacity: 0;
            transform: translateY(15px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        
        .chat-bubble-container.agent { align-items: flex-start; }
        .chat-bubble-container.user { align-items: flex-end; }
        .chat-bubble-container.system { align-items: center; margin: 4px 0; }
        
        .chat-bubble { 
          width: fit-content; 
          max-width: 85%; 
          padding: 14px 20px;
          border-radius: 18px; 
          font-size: 15px; 
          line-height: 1.5; 
          position: relative;
          opacity: 0;
          animation: bubbleAppear 0.2s ease-out 0.1s forwards;
        }
        
        @keyframes bubbleAppear {
          to { opacity: 1; }
        }
        
        .chat-bubble.agent, .chat-bubble.ai { 
          background: rgba(255,255,255,0.12);
          color: #eee; 
          border-bottom-left-radius: 6px; 
          border: 1px solid rgba(255,255,255,0.08);
          backdrop-filter: blur(8px);
        }
        .chat-bubble.agent.human { 
          background: rgba(16, 185, 129, 0.2); 
          border-color: rgba(16, 185, 129, 0.4);
        }
        .chat-bubble.user { 
          background: var(--gradient-primary); 
          color: #fff; 
          border-bottom-right-radius: 6px;
          box-shadow: 0 4px 15px rgba(37,99,235,0.3);
        }
        .chat-bubble.sales { 
          background: rgba(37, 99, 235, 0.2); 
          border: 1px solid rgba(37, 99, 235, 0.4);
        }
        .chat-bubble.support { 
          background: rgba(16, 185, 129, 0.2); 
          border: 1px solid rgba(16, 185, 129, 0.4);
        }
        
        /* TYPING DOTS CSS - FIXED */
        .typing-indicator { 
          display: flex; 
          gap: 6px; 
          align-items: center; 
          height: 20px; 
          padding: 0 6px;
        }
        .typing-indicator span { 
          width: 7px; 
          height: 7px; 
          background: rgba(255,255,255,0.8); 
          border-radius: 50%; 
          animation: typingBounce 1.4s infinite ease-in-out; 
        }
        .typing-indicator span:nth-child(1) { animation-delay: 0s; }
        .typing-indicator span:nth-child(2) { animation-delay: 0.16s; }
        .typing-indicator span:nth-child(3) { animation-delay: 0.32s; }
        
        @keyframes typingBounce {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-6px); }
        }
        
        .system-event-message { 
          text-align: center; 
          color: rgba(255,255,255,0.5); 
          font-size: 12px; 
          font-weight: 700; 
          text-transform: uppercase; 
          margin: 8px 0; 
          letter-spacing: 0.1em; 
          display: flex; align-items: center; justify-content: center; gap: 8px;
          animation: messageFadeIn 0.2s ease-out forwards;
          opacity: 0;
        }
        .system-event-message::before, .system-event-message::after {
          content: '';
          height: 1px;
          width: 30px;
          background: rgba(255,255,255,0.2);
        }
        
        @keyframes messageFadeIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        
        .system-note {
          background: linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 100%);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-left: 4px solid var(--accent);
          padding: 16px 20px;
          border-radius: 12px;
          margin: 12px 0;
          width: 95%;
          backdrop-filter: blur(5px);
        }
        .note-label { 
          color: #60a5fa; 
          font-size: 12px; 
          text-transform: uppercase; 
          letter-spacing: 0.1em; 
          font-weight: 800; 
          margin-bottom: 10px; 
        }
        .system-note-content { 
          color: rgba(255, 255, 255, 0.95); 
          font-size: 14px; 
          font-family: 'Monaco', 'Consolas', monospace; 
          line-height: 1.7; 
        }
        
        .chat-options { 
          display: flex; 
          flex-wrap: wrap; 
          gap: 10px; 
          margin-top: 14px; 
        }
        .chat-options.vertical { flex-direction: column; align-items: flex-start; }
        
        .chat-option-btn { 
          background: rgba(255,255,255,0.1); 
          border: 1px solid rgba(255,255,255,0.2); 
          color: white; 
          padding: 10px 18px; 
          border-radius: 24px; 
          cursor: pointer; 
          font-size: 14px; 
          font-weight: 600; 
          transition: all 0.2s var(--ease-elite); 
          backdrop-filter: blur(5px);
        }
        .chat-option-btn:hover { 
          background: var(--gradient-primary); 
          border-color: var(--accent); 
          transform: translateY(-2px); 
          box-shadow: 0 6px 20px rgba(37,99,235,0.3);
        }

        .chat-input-mock { 
          padding: 18px 20px; 
          background: rgba(255,255,255,0.05); 
          color: #94a3b8; 
          display: flex; 
          justify-content: space-between; 
          border-top: 1px solid rgba(255,255,255,0.1); 
          font-size: 14px;
          font-weight: 500;
        }
        .status-indicator { 
          display: flex; 
          align-items: center; 
          gap: 8px; 
          color: var(--success); 
          font-weight: 700; 
          font-size: 13px; 
          letter-spacing: 0.5px;
        }
        .pulse-dot-green { 
          width: 10px; 
          height: 10px; 
          background: var(--success); 
          border-radius: 50%; 
          box-shadow: 0 0 0 6px rgba(16,185,129,0.25); 
          animation: pulse 2s infinite; 
        }
        
        .glow-behind-demo { 
          position: absolute; 
          inset: -80px; 
          background: var(--primary); 
          opacity: 0.4; 
          filter: blur(140px); 
          z-index: 1; 
          border-radius: 50%; 
          animation: slowPulse 4s infinite alternate;
        }
        @keyframes slowPulse {
          0% { opacity: 0.25; transform: scale(1); }
          100% { opacity: 0.5; transform: scale(1.1); }
        }

        /* --- DASHBOARD MOCK COMPONENTS - PREMIUM --- */
        .section-dark { 
          background: var(--bg-dark); 
          color: var(--text-dark); 
          position: relative; 
          overflow: hidden;
        }
        /* Noise Texture */
        .section-dark::before {
            content: "";
            position: absolute;
            inset: 0;
            background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.04'/%3E%3C/svg%3E");
            opacity: 0.4;
            pointer-events: none;
            z-index: 0;
        }
        .section-dark .container { position: relative; z-index: 1; }
        .section-dark h2 { color: #fff; }
        .section-dashboard { overflow: hidden; padding: 120px 0; }
        .dashboard-visual-container { position: relative; margin-top: 40px; perspective: 1200px; }
        .dashboard-hero-title { 
          font-size: clamp(36px, 4vw, 56px); 
          line-height: 1.05; 
          margin-bottom: 24px; 
          font-weight: 900; 
          color: #fff; 
          letter-spacing: -0.02em; 
        }
        .text-subtle { color: #94a3b8; font-weight: 500; }
        
        .browser-frame { 
          border-radius: 16px; 
          overflow: hidden; 
          box-shadow: 0 80px 140px -30px rgba(0,0,0,0.6); 
          border: 1px solid rgba(255,255,255,0.1); 
          transform: rotateX(5deg); 
          transition: transform 0.6s var(--ease-elite); 
          background: linear-gradient(135deg, #0c1117 0%, #0a0f14 100%);
          position: relative;
        }
        .browser-frame:hover { transform: rotateX(0deg) translateY(-5px); }
        .browser-frame::before {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(135deg, rgba(37,99,235,0.05) 0%, transparent 50%);
          pointer-events: none;
        }
        .safari-header { 
          background: rgba(255,255,255,0.03); 
          border-bottom: 1px solid rgba(255,255,255,0.08); 
          padding: 12px 18px; 
          display: grid; 
          grid-template-columns: 60px 1fr 60px; 
          align-items: center; 
          height: 48px; 
        }
        .safari-controls { display: flex; gap: 8px; }
        .s-dot { 
          width: 12px; 
          height: 12px; 
          border-radius: 50%; 
          background: #334155; 
          transition: transform 0.3s;
        }
        .s-dot:hover { transform: scale(1.2); }
        .s-dot.close { background: #ff5f57; } 
        .s-dot.min { background: #febc2e; } 
        .s-dot.max { background: #28c840; }
        .safari-url-bar { 
          background: rgba(0,0,0,0.3); 
          border-radius: 8px; 
          height: 30px; 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          color: #94a3b8; 
          font-size: 13px; 
          gap: 6px; 
        }
        .video-placeholder { 
          position: relative; 
          aspect-ratio: 16/9; 
          background: #0c1117; 
          overflow: hidden; 
        }
        .glow-dashboard { 
          position: absolute; 
          inset: 0; 
          background: var(--primary); 
          filter: blur(180px); 
          opacity: 0.15; 
          z-index: -1; 
        }

        /* LIVE DASHBOARD ANIMATIONS - PREMIUM */
        .live-dashboard-bg { 
          display: flex; 
          height: 100%; 
          width: 100%; 
          background: linear-gradient(135deg, #0F172A 0%, #0b1118 100%);
          position: relative;
        }
        .dash-nav-rail { 
          width: 60px; 
          border-right: 1px solid rgba(255,255,255,0.08); 
          display: flex; 
          flex-direction: column; 
          align-items: center; 
          padding-top: 24px; 
          gap: 24px; 
        }
        .dash-icon { 
          width: 34px; 
          height: 34px; 
          background: rgba(255,255,255,0.08); 
          border-radius: 8px; 
          transition: all 0.3s var(--ease-elite);
        }
        .dash-icon:hover { 
          background: rgba(255,255,255,0.15); 
          transform: scale(1.05);
        }
        .dash-icon.active { 
          background: var(--primary); 
          box-shadow: 0 0 20px rgba(37,99,235,0.4);
        }
        .dash-icon.bottom { 
          margin-top: auto; 
          margin-bottom: 24px; 
          border-radius: 50%; 
          width: 36px; height: 36px;
        }
        
        .dash-list-col { 
          width: 220px; 
          border-right: 1px solid rgba(255,255,255,0.08); 
          padding: 18px; 
          display: flex; 
          flex-direction: column; 
          gap: 12px; 
        }
        .dash-search-bar { 
          height: 34px; 
          background: rgba(255,255,255,0.05); 
          border-radius: 8px; 
          margin-bottom: 12px; 
          border: 1px solid rgba(255,255,255,0.05);
        }
        .dash-thread-item { 
          height: 60px; 
          border-radius: 10px; 
          display: flex; 
          align-items: center; 
          padding: 0 12px; 
          gap: 12px; 
          opacity: 0; 
          animation: fadeIn 0.5s forwards; 
          background: rgba(255,255,255,0.03);
          transition: all 0.3s;
          cursor: pointer;
        }
        .dash-thread-item:hover {
          background: rgba(255,255,255,0.08);
        }
        .dash-thread-item.active { 
          background: rgba(37,99,235,0.15); 
          border: 1px solid rgba(37,99,235,0.3);
          box-shadow: 0 0 15px rgba(37,99,235,0.2);
        }
        .dt-avatar { 
          width: 36px; 
          height: 36px; 
          border-radius: 50%; 
          color: #fff; 
          font-size: 12px; 
          font-weight: 800; 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          box-shadow: 0 4px 10px rgba(0,0,0,0.2);
        }
        .bg-1 { background: #3b82f6; } 
        .bg-2 { background: #8b5cf6; } 
        .bg-3 { background: #10b981; }
        .dt-lines { flex: 1; display: flex; flex-direction: column; gap: 6px; }
        .dt-l1 { height: 10px; width: 60%; background: rgba(255,255,255,0.2); border-radius: 4px; }
        .dt-l2 { height: 8px; width: 90%; background: rgba(255,255,255,0.1); border-radius: 4px; }
        .i2 { animation-delay: 0.1s; } .i3 { animation-delay: 0.2s; }
        
        .dash-chat-col { flex: 1; display: flex; flex-direction: column; position: relative; }
        .dash-chat-header { 
          height: 64px; 
          border-bottom: 1px solid rgba(255,255,255,0.08); 
          display: flex; 
          align-items: center; 
          justify-content: space-between; 
          padding: 0 24px; 
          transition: background 0.3s; 
        }
        .dash-chat-header .dc-title { 
          width: auto; 
          height: auto; 
          background: none; 
          color: #fff; 
          font-weight: 700; 
          font-size: 16px; 
        }
        .dc-actions { display: flex; gap: 8px; }
        .dc-btn { 
          width: 26px; 
          height: 26px; 
          background: rgba(255,255,255,0.1); 
          border-radius: 6px; 
          transition: all 0.2s;
        }
        .dc-btn:hover {
          background: rgba(255,255,255,0.2);
          transform: scale(1.1);
        }
        .dc-btn.primary { 
          background: var(--primary); 
          box-shadow: 0 0 15px rgba(37,99,235,0.4);
        }
        
        .dash-chat-stream { 
          padding: 22px; 
          display: flex; 
          flex-direction: column; 
          gap: 14px; 
          flex: 1; 
          overflow-y: auto; 
          height: calc(100% - 130px); 
          scroll-behavior: smooth;
          -webkit-overflow-scrolling: touch;
        }
        
        /* Ensure typing indicator is treated as a message */
        .dash-chat-stream .chat-bubble-container {
          opacity: 0;
          animation: messageSlideIn 0.3s ease-out forwards;
        }
        
        .dc-msg { 
          height: 44px; 
          border-radius: 10px; 
          width: 60%; 
          opacity: 0; 
          animation: slideUpFade 0.4s forwards; 
        }
        .m1 { background: rgba(255,255,255,0.05); align-self: flex-start; animation-delay: 0.4s; }
        .m2 { background: rgba(255,255,255,0.05); align-self: flex-start; width: 50%; animation-delay: 0.6s; }
        .m3 { background: rgba(37,99,235,0.25); border: 1px solid rgba(37,99,235,0.4); align-self: flex-end; width: 55%; animation-delay: 1.2s; }
        .m4 { background: rgba(255,255,255,0.05); align-self: flex-start; width: 40%; animation-delay: 2.2s; }
        
        .dash-composer { 
          height: 74px; 
          border-top: 1px solid rgba(255,255,255,0.08); 
          padding: 16px 22px; 
          display: flex; 
          gap: 10px; 
          align-items: center; 
        }
        .dc-input { 
          flex: 1; 
          height: 38px; 
          background: rgba(255,255,255,0.05); 
          border-radius: 8px; 
          border: 1px solid rgba(255,255,255,0.05);
        }
        .dc-send { 
          width: 38px; 
          height: 38px; 
          background: var(--primary); 
          border-radius: 8px; 
          transition: all 0.2s;
        }
        .dc-send:hover {
          transform: scale(1.05);
          box-shadow: 0 0 15px rgba(37,99,235,0.5);
        }
        
        .dash-info-col { 
          width: 240px; 
          border-left: 1px solid rgba(255,255,255,0.08); 
          padding: 22px; 
          display: flex; 
          flex-direction: column; 
          gap: 22px; 
        }
        .di-section { 
          background: rgba(255,255,255,0.05); 
          border-radius: 12px; 
          border: 1px solid rgba(255,255,255,0.05);
        }
        .s1 { height: 86px; } .s2 { height: 126px; } .s3 { height: 156px; }

        /* --- FEATURES (Tabs) - PREMIUM --- */
        .features_section { padding: 100px 0; background: #F8FAFC; }
        .features_container { max-width: 1200px; margin: 0 auto; padding: 0 24px; }
        .features-header { text-align: center; max-width: 620px; margin: 0 auto 70px; }
        .features-header h2 { font-size: 40px; margin-bottom: 20px; color: #0F172A; font-weight: 800; letter-spacing: -0.02em; }
        .features-header p { font-size: 20px; color: #64748B; font-weight: 500; }
        .features-tabs_component { display: grid; grid-template-columns: 360px 1fr; gap: 70px; align-items: center; }
        .tabs-nav { display: flex; flex-direction: column; gap: 16px; }
        .tab-btn { 
          display: flex; 
          align-items: flex-start; 
          gap: 18px; 
          padding: 24px; 
          background: transparent; 
          border: none; 
          text-align: left; 
          cursor: pointer; 
          border-radius: 16px; 
          transition: all 0.3s var(--ease-elite); 
        }
        .tab-btn:hover { background: rgba(255,255,255,0.6); }
        .tab-btn.active { 
          background: #fff; 
          box-shadow: 0 10px 30px rgba(0,0,0,0.08); 
          transform: translateY(-2px);
        }
        .tab-icon { 
          color: #94A3B8; 
          margin-top: 2px; 
          transition: all 0.3s var(--ease-elite);
        }
        .tab-btn.active .tab-icon { 
          color: var(--primary); 
          transform: scale(1.1);
        }
        .tab-title { 
          font-weight: 700; 
          font-size: 20px; 
          color: #1E293B; 
          margin-bottom: 6px; 
          transition: color 0.3s;
        }
        .tab-desc { 
          font-size: 16px; 
          color: #64748B; 
          line-height: 1.5; 
        }
        .tab-btn.active .tab-title { color: var(--primary); }
        .tab-visual-wrapper { 
          height: 480px; 
          background: linear-gradient(135deg, #0F172A 0%, #1e293b 100%); 
          border-radius: 24px; 
          position: relative; 
          overflow: hidden; 
          box-shadow: 0 30px 60px -15px rgba(37, 99, 235, 0.3); 
          display: flex; 
          align-items: center; 
          justify-content: center;
          border: 1px solid rgba(255,255,255,0.08);
        }
        .tab-visual-wrapper::before {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 80% 20%, rgba(37,99,235,0.15) 0%, transparent 50%);
          pointer-events: none;
        }
        .visual-fade-in { width: 100%; height: 100%; animation: fadeInScale 0.4s ease-out forwards; }
        
        /* FEATURE VISUALIZATIONS CSS - ELITE */
        .viz-container { 
          width: 100%; 
          height: 100%; 
          position: relative; 
          padding: 48px; 
          display: none; /* HIDDEN BY DEFAULT - ONLY SHOW WHEN ACTIVE */
          flex-direction: column; 
          align-items: center; 
          justify-content: center; 
        }
        .viz-container.active { 
          display: flex; /* SHOW WHEN ACTIVE */
        }
        
        /* Proactive Engagement Animation */
        .viz-proactive .viz-overlay {
            position: relative;
            width: 300px;
            height: 200px;
        }
        .viz-proactive .viz-visitor-pulse {
            position: absolute;
            bottom: 20px;
            right: 30px;
            width: 12px;
            height: 12px;
            background: #ef4444;
            border-radius: 50%;
            animation: pulseRed 2s infinite;
            z-index: 2;
        }
        @keyframes pulseRed {
            0% { box-shadow: 0 0 0 0 rgba(239,68,68,0.7); }
            70% { box-shadow: 0 0 0 12px rgba(239,68,68,0); }
            100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); }
        }
        .viz-proactive .viz-visitor-card {
            position: absolute;
            bottom: 40px;
            right: 0;
            width: 180px;
            background: #1e293b;
            border-radius: 12px;
            padding: 12px;
            border: 1px solid #334155;
            display: flex;
            gap: 10px;
            align-items: center;
            animation: floatUp 3s infinite ease-in-out;
            z-index: 3;
        }
        @keyframes floatUp {
            0%, 100% { transform: translateY(0); }
            50% { transform: translateY(-8px); }
        }
        .viz-visitor-avatar { font-size: 24px; }
        .viz-visitor-text { flex: 1; display: flex; flex-direction: column; gap: 6px; }
        .viz-visitor-line {
            height: 8px;
            background: rgba(255,255,255,0.15);
            border-radius: 4px;
        }
        .viz-visitor-line.l1 { width: 80%; }
        .viz-visitor-line.l2 { width: 60%; }
        .viz-proactive .viz-ai-bubble {
            position: absolute;
            top: 40px;
            left: 20px;
            background: linear-gradient(135deg, #2563eb 0%, #60a5fa 100%);
            border-radius: 18px;
            padding: 12px 18px;
            color: white;
            font-weight: 600;
            animation: popIn 0.5s var(--ease-elastic) forwards;
            opacity: 0;
            transform: scale(0);
            animation-delay: 1.5s;
            z-index: 4;
            box-shadow: 0 10px 30px rgba(37,99,235,0.4);
        }
        @keyframes popIn {
          0% { opacity: 0; transform: scale(0); }
          60% { transform: scale(1.1); }
          100% { opacity: 1; transform: scale(1); }
        }
        .viz-ai-typing { margin-top: 8px; }
        .viz-caption {
            color: #94a3b8;
            font-size: 14px;
            margin-top: 20px;
            text-align: center;
            max-width: 280px;
            line-height: 1.5;
        }

        /* Smart Qualify Animation - Premium Icon Styles */
        .viz-qualify .viz-flow-steps {
            display: flex;
            align-items: flex-start;
            gap: 30px;
            margin-bottom: 30px;
            justify-content: center;
        }
        .viz-step {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            width: 100px;
            opacity: 0;
            transform: translateY(20px);
            animation: slideUpFade 0.6s forwards;
        }
        .viz-step:nth-child(1) { animation-delay: 0.2s; }
        .viz-step:nth-child(3) { animation-delay: 0.4s; }
        .viz-step:nth-child(5) { animation-delay: 0.6s; }
        .viz-step-icon {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background: rgba(255,255,255,0.08);
            border: 1px solid rgba(255,255,255,0.12);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s var(--ease-elite);
            position: relative;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
        }
        .viz-step-icon svg {
            width: 24px;
            height: 24px;
        }
        .viz-step:hover .viz-step-icon {
            background: rgba(37,99,235,0.15);
            transform: scale(1.1);
            box-shadow: 0 6px 25px rgba(37,99,235,0.3);
        }
        .viz-step-text {
            font-size: 12px;
            color: #94a3b8;
            text-align: center;
            font-weight: 600;
            margin-top: 8px;
            line-height: 1.4;
            max-width: 80px;
        }
        .viz-step-arrow {
            color: #64748b;
            font-size: 20px;
            opacity: 0;
            animation: slideRight 0.5s forwards;
            animation-delay: 0.8s;
            font-weight: 700;
            margin-top: 24px;
        }
        @keyframes slideRight {
            from { opacity: 0; transform: translateX(-10px); }
            to { opacity: 1; transform: translateX(0); }
        }
        .viz-qualify-result {
            background: rgba(37,99,235,0.15);
            border: 1px solid rgba(37,99,235,0.3);
            border-radius: 12px;
            padding: 12px 20px;
            display: flex;
            align-items: center;
            gap: 12px;
            opacity: 0;
            animation: slideUpFade 0.6s forwards;
            animation-delay: 1.2s;
            max-width: 240px;
        }
        .viz-result-check {
            color: var(--success);
            font-size: 20px;
            font-weight: 800;
        }
        .viz-result-text {
            color: #fff;
            font-weight: 600;
            font-size: 14px;
        }
        .viz-result-text span {
            color: var(--primary);
            font-weight: 800;
        }

        /* Handover Animation - FIXED: CIRCLES AND LOGOS */
        .viz-handover .viz-transfer-lines {
            position: absolute;
            top: 50%;
            left: 0;
            right: 0;
            height: 2px;
            background: rgba(255,255,255,0.1);
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 60px;
        }
        .viz-handover .viz-transfer-line {
            height: 2px;
            width: 40%;
            background: linear-gradient(90deg, var(--primary), transparent);
            animation: lineExpand 2s infinite;
        }
        @keyframes lineExpand {
            0%, 100% { width: 0%; opacity: 0; }
            50% { width: 40%; opacity: 1; }
        }
        .viz-handover .viz-transfer-point {
            width: 12px;
            height: 12px;
            background: var(--primary);
            border-radius: 50%;
            animation: pulse 2s infinite;
        }
        .viz-handover .viz-transfer-icons {
            display: flex;
            align-items: center;
            gap: 30px;
            margin-bottom: 30px;
        }
        .viz-icon-wrapper {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            opacity: 0;
            transform: translateY(20px);
            animation: slideUpFade 0.6s forwards;
        }
        .viz-icon-wrapper:nth-child(1) { animation-delay: 0.2s; }
        .viz-icon-wrapper:nth-child(3) { animation-delay: 0.4s; }
        .viz-icon {
            width: 60px;
            height: 60px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 28px;
            border: 2px solid;
            background: rgba(255,255,255,0.05);
            transition: all 0.3s;
        }
        .viz-icon.ai {
            border-color: var(--primary);
            color: var(--primary);
            background: rgba(37,99,235,0.1);
        }
        .viz-icon.human {
            border-color: var(--success);
            color: var(--success);
            background: rgba(16,185,129,0.1);
        }
        .viz-icon-wrapper:hover .viz-icon {
            transform: scale(1.1);
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
        }
        .viz-icon-label {
            font-size: 13px;
            color: #94a3b8;
            font-weight: 700;
            letter-spacing: 0.5px;
        }
        .viz-handover .viz-history {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
        }
        .viz-history-item {
            width: 160px;
            height: 10px;
            background: rgba(255,255,255,0.1);
            border-radius: 5px;
            opacity: 0;
            animation: slideUpFade 0.5s forwards;
        }
        .viz-history-item:nth-child(1) { animation-delay: 0.8s; }
        .viz-history-item:nth-child(2) { animation-delay: 0.9s; }
        .viz-history-item:nth-child(3) { animation-delay: 1s; }
        .viz-history-label {
            color: #64748b;
            font-size: 12px;
            margin-top: 10px;
            font-weight: 600;
            opacity: 0;
            animation: fadeIn 0.5s forwards;
            animation-delay: 1.2s;
        }

        /* --- OUTCOMES SECTION - PREMIUM DESIGN --- */
        .section-outcomes {
            padding: 100px 0;
            background: #0f172a;
            color: #fff;
            position: relative;
            overflow: hidden;
        }
        .section-outcomes::before {
            content: "";
            position: absolute;
            inset: 0;
            background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.04'/%3E%3C/svg%3E");
            opacity: 0.4;
            pointer-events: none;
            z-index: 0;
        }
        .outcomes-header {
            text-align: center;
            margin-bottom: 50px;
        }
        .outcomes-header h2 {
            font-size: 42px;
            font-weight: 900;
            letter-spacing: -0.02em;
            margin-bottom: 16px;
        }
        .outcomes-container {
            display: flex;
            flex-direction: column;
            gap: 30px;
            max-width: 1200px;
            margin: 0 auto;
            position: relative;
            z-index: 1;
        }
        
        /* TOP TABS */
        .outcomes-tabs {
            display: flex;
            justify-content: center;
            gap: 12px;
            background: rgba(255,255,255,0.05);
            padding: 10px;
            border-radius: 16px;
            border: 1px solid rgba(255,255,255,0.1);
            width: fit-content;
            margin: 0 auto;
        }
        .outcomes-tab-item {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 14px 24px;
            background: transparent;
            border: none;
            border-radius: 12px;
            cursor: pointer;
            transition: all 0.3s var(--ease-elite);
            color: #94a3b8;
            font-weight: 600;
            font-size: 15px;
            white-space: nowrap;
        }
        .outcomes-tab-item:hover {
            background: rgba(255,255,255,0.08);
            color: #fff;
            transform: translateY(-2px);
        }
        .outcomes-tab-item.active {
            background: rgba(37,99,235,0.15);
            color: #fff;
            border: 1px solid rgba(37,99,235,0.3);
            box-shadow: 0 0 20px rgba(37,99,235,0.2);
        }
        .outcomes-tab-icon {
            font-size: 18px;
            width: 26px;
            height: 26px;
            background: rgba(255,255,255,0.1);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s;
        }
        .outcomes-tab-item:hover .outcomes-tab-icon {
            background: rgba(37,99,235,0.2);
            transform: scale(1.1);
        }
        .outcomes-tab-item.active .outcomes-tab-icon {
            background: var(--primary);
        }
        .outcomes-tab-title {
            flex: 1;
        }
        
        /* CONTENT - TEXT LEFT, ANIMATION RIGHT (BETTER LAYOUT) */
        .outcomes-content-wrapper {
            display: flex;
            flex-direction: column;
            gap: 30px;
            align-items: center;
        }
        .outcomes-content {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 50px;
            align-items: center;
            max-width: 1200px;
            width: 100%;
        }
        .outcomes-details {
            background: rgba(255,255,255,0.03);
            padding: 40px;
            border-radius: 16px;
            border: 1px solid rgba(255,255,255,0.08);
            backdrop-filter: blur(10px);
            height: 100%;
            display: flex;
            flex-direction: column;
            justify-content: center;
            max-width: 500px;
            margin: 0 auto;
        }
        .outcomes-metric {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 16px;
        }
        .outcomes-metric-value {
            font-size: 56px;
            font-weight: 900;
            background: linear-gradient(135deg, var(--primary) 0%, #60a5fa 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            line-height: 1;
        }
        .outcomes-metric-label {
            font-size: 18px;
            color: #94a3b8;
            font-weight: 600;
            margin-top: 10px;
        }
        .outcomes-headline {
            font-size: 32px;
            font-weight: 800;
            margin-bottom: 16px;
            letter-spacing: -0.02em;
            color: #fff;
            line-height: 1.2;
        }
        .outcomes-subhead {
            font-size: 18px;
            color: #94a3b8;
            line-height: 1.6;
            margin-bottom: 28px;
            font-weight: 500;
        }
        .outcomes-cta {
            color: #fff;
            text-decoration: none;
            font-weight: 700;
            font-size: 16px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 14px 24px;
            background: rgba(255,255,255,0.1);
            border-radius: 10px;
            transition: all 0.3s var(--ease-elite);
            border: 1px solid rgba(255,255,255,0.15);
            align-self: flex-start;
        }
        .outcomes-cta:hover {
            background: var(--gradient-primary);
            border-color: transparent;
            transform: translateY(-2px);
            box-shadow: 0 10px 30px rgba(37,99,235,0.4);
        }
        .outcomes-visual-wrapper {
            background: linear-gradient(135deg, rgba(30,41,59,0.8) 0%, rgba(15,23,42,0.9) 100%);
            border-radius: 24px;
            border: 1px solid rgba(255,255,255,0.1);
            padding: 50px;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 420px;
            position: relative;
            overflow: hidden;
            max-width: 600px;
            margin: 0 auto;
        }
        .outcomes-visual-wrapper::before {
            content: '';
            position: absolute;
            inset: 0;
            background: radial-gradient(circle at 70% 30%, rgba(37,99,235,0.2) 0%, transparent 50%);
            pointer-events: none;
        }
        .outcomes-visual-content {
            position: relative;
            z-index: 2;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        
        /* Outcomes Visual Styles */
        .outcome-visual {
            width: 100%;
            height: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 20px;
            opacity: 0;
            animation: fadeInScale 0.6s var(--ease-elite) forwards;
        }
        .outcome-visual.calendar .outcome-cal-frame {
            width: 280px;
            background: #1e293b;
            border-radius: 12px;
            overflow: hidden;
            border: 1px solid #334155;
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
        }
        .outcome-cal-header {
            background: linear-gradient(90deg, var(--primary) 0%, #3b82f6 100%);
            padding: 14px 18px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            color: white;
        }
        .outcome-cal-dots span {
            display: inline-block;
            width: 6px;
            height: 6px;
            background: rgba(255,255,255,0.7);
            border-radius: 50%;
            margin-right: 4px;
        }
        .outcome-cal-date {
            font-weight: 700;
            font-size: 16px;
        }
        .outcome-cal-body {
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .outcome-cal-slot {
            height: 40px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 14px;
            font-size: 14px;
            font-weight: 600;
        }
        .outcome-cal-slot.free {
            background: rgba(255,255,255,0.05);
            color: #94a3b8;
        }
        .outcome-cal-slot.booked {
            background: rgba(37,99,235,0.2);
            border: 1px solid rgba(37,99,235,0.4);
            color: #fff;
        }
        .outcome-cal-tag {
            background: rgba(255,255,255,0.2);
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 800;
        }
        .outcome-cal-check {
            width: 48px;
            height: 48px;
            background: var(--success);
            color: white;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 900;
            font-size: 24px;
            box-shadow: 0 8px 20px rgba(16,185,129,0.3);
            animation: pulse 2s infinite;
        }
        
        /* Ticket Visual */
        .outcome-visual.ticket .outcome-ticket-stack {
            display: flex;
            flex-direction: column;
            gap: 10px;
            width: 280px;
        }
        .outcome-ticket-card {
            background: #1e293b;
            border: 1px solid #334155;
            border-radius: 10px;
            padding: 14px 18px;
            display: flex;
            align-items: center;
            gap: 14px;
            animation: slideUpFade 0.4s forwards;
            opacity: 0;
        }
        .outcome-ticket-card.resolved {
            background: rgba(16,185,129,0.1);
            border-color: rgba(16,185,129,0.3);
            color: #10b981;
        }
        .outcome-ticket-card.active {
            background: rgba(37,99,235,0.1);
            border-color: rgba(37,99,235,0.3);
            color: #1752f3;
        }
        .outcome-ticket-card:nth-child(1) { animation-delay: 0.2s; }
        .outcome-ticket-card:nth-child(2) { animation-delay: 0.4s; }
        .outcome-ticket-card:nth-child(3) { animation-delay: 0.6s; }
        .outcome-ticket-icon {
            width: 26px;
            height: 26px;
            border-radius: 50%;
            background: rgba(255,255,255,0.1);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 800;
            font-size: 16px;
        }
        .outcome-ticket-card.resolved .outcome-ticket-icon {
            background: var(--success);
            color: white;
        }
        .outcome-ticket-card.active .outcome-ticket-icon {
            background: var(--primary);
            color: white;
            animation: pulse 2s infinite;
        }
        .outcome-ticket-text {
            font-weight: 600;
            font-size: 16px;
        }
        .outcome-ticket-ai {
            margin-top: 24px;
            background: linear-gradient(135deg, #2563eb 0%, #3b82f6 100%);
            padding: 14px 18px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            gap: 12px;
            animation: slideUpFade 0.6s forwards;
            opacity: 0;
            animation-delay: 0.8s;
            box-shadow: 0 10px 30px rgba(37,99,235,0.4);
        }
        .outcome-ticket-ai-icon {
            font-size: 24px;
        }
        .outcome-ticket-ai-text {
            font-weight: 700;
            font-size: 16px;
        }

        /* Handoff Visual */
        .outcome-visual.handoff .outcome-handoff-container {
            width: 240px;
            height: 240px;
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .outcome-handoff-line {
            position: absolute;
            width: 100%;
            height: 2px;
            background: linear-gradient(90deg, var(--primary) 0%, transparent 50%);
            animation: lineExpand 2s infinite;
        }
        .outcome-handoff-points {
            position: absolute;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 36px;
        }
        .outcome-handoff-point {
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background: #334155;
        }
        .outcome-handoff-point.ai {
            background: var(--primary);
            animation: pulse 2s infinite;
        }
        .outcome-handoff-point.human {
            background: var(--success);
            animation: pulse 2s infinite;
            animation-delay: 1s;
        }
        .outcome-handoff-point.transfer {
            background: #fff;
            transform: scale(1.5);
        }
        .outcome-handoff-context {
            position: absolute;
            bottom: 24px;
            left: 50%;
            transform: translateX(-50%);
            display: flex;
            flex-direction: column;
            gap: 5px;
            width: 140px;
            opacity: 0;
            animation: fadeIn 0.5s forwards;
            animation-delay: 0.8s;
        }
        .outcome-context-bar {
            height: 8px;
            background: rgba(255,255,255,0.15);
            border-radius: 4px;
        }

        /* --- INTEGRATIONS SECTION - PREMIUM DESIGN - FIXED: BIGGER LOGOS, NO NAMES --- */
        .section-integrations {
            padding: 100px 0;
            background: #f8fafc;
        }
        .section-integrations h2 {
            font-size: 40px;
            font-weight: 900;
            color: #0f172a;
            margin-bottom: 40px;
            letter-spacing: -0.02em;
        }
        .integrations-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 40px;
            max-width: 1000px;
            margin: 0 auto;
            padding: 0 20px;
        }
        .integration-item {
            opacity: 0;
            transform: translateY(20px);
            animation: slideUpFade 0.6s forwards;
        }
        .integration-logo-wrapper {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 16px;
            transition: all 0.4s var(--ease-elite);
            cursor: pointer;
            min-height: 160px;
            justify-content: center;
            padding: 24px;
            background: #fff;
            border-radius: 16px;
            border: 1px solid #e2e8f0;
            box-shadow: 0 4px 15px rgba(0,0,0,0.05);
        }
        .integration-logo-wrapper:hover {
            transform: translateY(-5px);
            box-shadow: 0 10px 30px rgba(0,0,0,0.1);
            border-color: #cbd5e1;
        }
        .integration-logo-svg {
            width: 80px;
            height: 80px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 900;
            font-size: 24px;
            color: white;
            letter-spacing: 0.5px;
            filter: grayscale(100%);
            transition: filter 0.3s ease;
            object-fit: contain;
        }
        .integration-logo-wrapper:hover .integration-logo-svg {
            filter: grayscale(0%);
        }
        .integration-initials {
            text-shadow: 0 2px 4px rgba(0,0,0,0.2);
        }

        /* --- FAQ ACCORDION - PREMIUM MODERN --- */
        .faq-list {
            display: flex;
            flex-direction: column;
            gap: 16px;
        }
        .faq-item {
            background: #fff;
            border-radius: 12px;
            padding: 0;
            overflow: hidden;
            border: 1px solid #e2e8f0;
            cursor: pointer;
            transition: all 0.3s var(--ease-elite);
            opacity: 0;
            transform: translateY(20px);
            animation: slideUpFade 0.6s forwards;
        }
        .faq-item:hover {
            box-shadow: 0 8px 25px rgba(0,0,0,0.08);
            transform: translateY(-2px);
        }
        .faq-item.open {
            border-color: var(--primary);
            box-shadow: 0 8px 30px rgba(37,99,235,0.15);
        }
        .faq-question {
            padding: 24px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            transition: padding 0.3s;
        }
        .faq-q-text {
            font-weight: 700;
            font-size: 18px;
            color: #0f172a;
            transition: color 0.3s;
        }
        .faq-item.open .faq-q-text {
            color: var(--primary);
        }
        .faq-icon-wrapper {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            background: #f1f5f9;
            border-radius: 50%;
            color: #64748b;
            font-weight: 800;
            transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .faq-item.open .faq-icon-wrapper {
            background: var(--primary);
            color: white;
            transform: rotate(180deg);
        }
        .faq-icon {
            font-size: 20px;
            line-height: 1;
            transition: transform 0.3s;
        }
        .faq-answer-wrapper {
            max-height: 0;
            overflow: hidden;
            transition: max-height 0.5s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .faq-item.open .faq-answer-wrapper {
            max-height: 500px;
        }
        .faq-answer-inner {
            padding: 0 24px 24px 24px;
            color: #475569;
            font-size: 16px;
            line-height: 1.6;
            border-top: 1px solid #e2e8f0;
        }

        /* --- PRICING - PREMIUM MODERN --- */
        .pricing_section {
            padding: 100px 0;
            background: #fff;
        }
        .pricing-header {
            text-align: center;
            margin-bottom: 60px;
        }
        .pricing-header h2 {
            font-size: 42px;
            font-weight: 900;
            color: #0f172a;
            margin-bottom: 20px;
            letter-spacing: -0.02em;
        }
        .pricing-toggle-wrapper {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 16px;
            margin-top: 20px;
        }
        .toggle-label {
            font-weight: 700;
            font-size: 15px;
            color: #94a3b8;
            transition: all 0.3s;
        }
        .toggle-label.active {
            color: var(--primary);
        }
        .toggle-switch {
            width: 60px;
            height: 30px;
            background: #e2e8f0;
            border-radius: 999px;
            border: none;
            cursor: pointer;
            position: relative;
            transition: background 0.3s;
            padding: 4px;
        }
        .toggle-switch.on {
            background: var(--primary);
        }
        .toggle-thumb {
            width: 22px;
            height: 22px;
            background: white;
            border-radius: 50%;
            transition: transform 0.3s var(--ease-elastic);
            box-shadow: 0 2px 6px rgba(0,0,0,0.2);
        }
        .toggle-switch.on .toggle-thumb {
            transform: translateX(34px);
        }
        .discount-badge {
            background: #ecfdf5;
            color: #10b981;
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 800;
            margin-left: 6px;
            letter-spacing: 0.5px;
        }
        .pricing-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 30px;
            max-width: 1100px;
            margin: 0 auto;
        }
        .pricing-card {
            background: #fff;
            border-radius: 20px;
            padding: 36px 30px;
            border: 1px solid #e2e8f0;
            position: relative;
            transition: all 0.4s var(--ease-elite);
            display: flex;
            flex-direction: column;
            gap: 16px;
        }
        .pricing-card:hover {
            transform: translateY(-8px);
            box-shadow: 0 25px 50px -12px rgba(0,0,0,0.15);
            border-color: #cbd5e1;
        }
        .pricing-card.popular {
            background: linear-gradient(135deg, #f8fafc 0%, #ffffff 100%);
            border: 2px solid var(--primary);
            box-shadow: 0 20px 40px -15px rgba(37,99,235,0.2);
            transform: scale(1.05);
            z-index: 2;
        }
        .pricing-card.popular:hover {
            transform: scale(1.05) translateY(-8px);
            box-shadow: 0 30px 60px -15px rgba(37,99,235,0.3);
        }
        .popular-badge {
            position: absolute;
            top: -12px;
            left: 50%;
            transform: translateX(-50%);
            background: var(--gradient-primary);
            color: white;
            padding: 6px 16px;
            border-radius: 99px;
            font-size: 12px;
            font-weight: 800;
            letter-spacing: 0.5px;
            box-shadow: 0 8px 20px rgba(37,99,235,0.3);
        }
        .p-plan {
            font-size: 18px;
            font-weight: 800;
            color: #0f172a;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .p-price {
            font-size: 48px;
            font-weight: 900;
            color: #0f172a;
            line-height: 1;
            margin: 4px 0;
        }
        .p-price span {
            font-size: 20px;
            font-weight: 700;
            color: #64748b;
            margin-left: 4px;
        }
        .p-desc {
            color: #475569;
            font-weight: 500;
            font-size: 15px;
            line-height: 1.5;
            margin-bottom: 8px;
        }
        .p-features {
            list-style: none;
            margin: 12px 0 24px 0;
            flex-grow: 1;
        }
        .feature-item {
            padding: 10px 0;
            color: #334155;
            font-weight: 600;
            font-size: 15px;
            display: flex;
            align-items: center;
            gap: 10px;
            border-bottom: 1px dashed #e2e8f0;
        }
        .feature-item:last-child {
            border-bottom: none;
        }
        .feature-item.highlight {
            color: var(--primary);
        }
        .feature-item::before {
            content: '✓';
            color: var(--success);
            font-weight: 800;
            font-size: 14px;
        }
        .feature-item.highlight::before {
            color: var(--primary);
        }
        .btn-outline-dark {
            background: transparent;
            color: #0f172a;
            border: 2px solid #e2e8f0;
            padding: 14px 28px;
            border-radius: 12px;
            font-weight: 800;
            font-size: 15px;
            text-decoration: none;
            display: inline-block;
            transition: all 0.3s var(--ease-elite);
            text-align: center;
        }
        .btn-outline-dark:hover {
            background: #0f172a;
            color: white;
            border-color: #0f172a;
            transform: translateY(-2px);
        }
        .btn-primary-glow {
            background: var(--gradient-primary);
            color: white;
            border: none;
            padding: 14px 28px;
            border-radius: 12px;
            font-weight: 800;
            font-size: 15px;
            text-decoration: none;
            display: inline-block;
            transition: all 0.3s var(--ease-elite);
            box-shadow: 0 10px 25px rgba(37,99,235,0.3);
            text-align: center;
        }
        .btn-primary-glow:hover {
            transform: translateY(-3px);
            box-shadow: 0 15px 35px rgba(37,99,235,0.45);
        }

        /* --- CTA SECTION - PREMIUM --- */
        .section-cta-white {
          padding: 100px 0;
          background: #fff;
          position: relative;
          overflow: hidden;
        }
        .container-fluid-cta {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px;
        }
        .cta-glass-box {
          background: var(--gradient-dark);
          border-radius: 24px;
          padding: 60px;
          position: relative;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,0.1);
          box-shadow: var(--shadow-elite);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
        }
        .cta-inner-glow {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at center, rgba(37,99,235,0.15) 0%, transparent 60%);
          pointer-events: none;
        }
        .cta-content-wrapper {
          position: relative;
          z-index: 2;
          max-width: 600px;
        }
        .cta-text h2 {
          color: #fff;
          font-size: clamp(32px, 4vw, 44px);
          font-weight: 900;
          letter-spacing: -0.02em;
          margin-bottom: 16px;
          line-height: 1.15;
        }
        .cta-buttons {
          margin-top: 32px;
          display: flex;
          justify-content: center;
          gap: 16px;
        }
        .btn-xl {
          background: #fff;
          color: #0f172a;
          padding: 18px 42px;
          border-radius: 16px;
          font-weight: 800;
          font-size: 18px;
          text-decoration: none;
          display: inline-block;
          transition: all 0.3s var(--ease-elite);
          border: 1px solid transparent;
          box-shadow: 0 8px 30px rgba(0,0,0,0.15);
        }
        .btn-xl:hover {
          transform: translateY(-4px);
          box-shadow: 0 15px 40px rgba(0,0,0,0.25);
          background: #f8fafc;
        }

        /* --- FOOTER - MODERN --- */
        .footer_component {
          background: #0f172a;
          color: #94a3b8;
          padding: 80px 0 40px;
          border-top: 1px solid rgba(255,255,255,0.08);
        }
        .footer-content {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px;
          display: grid;
          grid-template-columns: 1.5fr 1fr 1fr 1fr;
          gap: 40px;
        }
        .f-col {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .f-col.brand {
          gap: 16px;
        }
        .f-col h4 {
          color: #fff;
          font-weight: 700;
          font-size: 16px;
          margin-bottom: 8px;
          letter-spacing: 0.5px;
        }
        .f-col a {
          color: #94a3b8;
          text-decoration: none;
          transition: all 0.2s;
          font-weight: 500;
          font-size: 15px;
        }
        .f-col a:hover {
          color: #fff;
          transform: translateX(4px);
        }
        .footer-bottom-row {
          max-width: 1200px;
          margin: 50px auto 0;
          padding: 0 24px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-top: 1px solid rgba(255,255,255,0.08);
          padding-top: 30px;
        }
        .legal-group {
          display: flex;
          gap: 24px;
        }
        .legal-group a {
          color: #64748b;
          font-size: 14px;
          font-weight: 500;
          text-decoration: none;
          transition: color 0.2s;
        }
        .legal-group a:hover {
          color: #fff;
        }

        /* --- MOBILE RESPONSIVENESS - PREMIUM --- */
        @media (max-width: 960px) {
           .hero_section { padding-top: 100px; }
           .hero_container { grid-template-columns: 1fr; text-align: center; gap: 40px; }
           .hero_content { margin-bottom: 20px; }
           .heading-style-h1 { font-size: 42px; line-height: 1.15; }
           .hero_content p { margin: 0 auto 24px; font-size: 18px; }
           .hero-cta-group { justify-content: center; width: 100%; gap: 16px; }
           .btn-primary.large, .btn-secondary.large { width: 100%; text-align: center; }
           .demo-visual-wrapper { transform: none !important; margin-top: 20px; }
           .demo-visual-wrapper:hover { transform: none !important; }
           
           .features-tabs_component { grid-template-columns: 1fr; gap: 40px; }
           .tab-visual-wrapper { height: 400px; }
           
           .pricing-grid { grid-template-columns: 1fr; max-width: 500px; }
           .pricing-card.popular { transform: none; }
           .pricing-card.popular:hover { transform: translateY(-5px); }
           .footer-content { grid-template-columns: 1fr; gap: 40px; text-align: center; }
           .footer-bottom-row { flex-direction: column; gap: 20px; }
           .desktop-only { display: none; }
           .navbar_menu-button { display: flex; }
           
           /* Mobile CTA section adjustments */
           .cta-glass-box { padding: 40px 24px; }
           .cta-buttons { flex-direction: column; }
           .btn-xl { width: 100%; }
           
           /* Mobile FAQ & Pricing adjustments */
           .faq-q-text { font-size: 16px; }
           .pricing-card { padding: 28px 24px; }
           .p-price { font-size: 36px; }
           
           /* Mobile Outcomes Section */
           .outcomes-container { gap: 20px; }
           .outcomes-tabs { 
               flex-wrap: wrap; 
               justify-content: flex-start; 
               gap: 8px;
           }
           .outcomes-tab-item { padding: 12px 16px; font-size: 14px; }
           .outcomes-content { grid-template-columns: 1fr; gap: 20px; }
           .outcomes-details { padding: 24px; max-width: 100%; }
           .outcomes-metric-value { font-size: 42px; }
           .outcomes-headline { font-size: 24px; }
           .outcomes-subhead { font-size: 16px; }
           .outcomes-visual-wrapper { min-height: 320px; padding: 30px; }
           .outcome-visual.calendar .outcome-cal-frame,
           .outcome-visual.ticket .outcome-ticket-stack,
           .outcome-visual.handoff .outcome-handoff-container {
               width: 220px; /* Smaller on mobile */
           }
           
           /* Mobile Integrations */
           .integrations-grid { grid-template-columns: repeat(2, 1fr); gap: 20px; }
           .integration-logo-wrapper { min-height: 140px; padding: 20px; }
           .integration-logo-svg { width: 60px; height: 60px; }
        }
        
        /* --- ANIMATIONS KEYFRAMES --- */
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.7); }
          70% { box-shadow: 0 0 0 12px rgba(37, 99, 235, 0); }
          100% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0); }
        }
        
        @keyframes fadeIn {
          to { opacity: 1; }
        }
        
        @keyframes slideUpFade {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        
        @keyframes fadeInScale {
          from { opacity: 0; transform: scale(0.98); }
          to { opacity: 1; transform: scale(1); }
        }
        
        @keyframes slideUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
};
export default App;
