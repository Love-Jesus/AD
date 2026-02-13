import{r,j as e}from"./vendor-react-DyFI-VQY.js";import{H as A}from"./vendor-react-helmet-DqgHjgAj.js";import"./vendor-prop-types-DCsdl5Ut.js";import"./vendor-react-fast-compare-CczbxhJD.js";import"./vendor-object-assign-CU4HOk05.js";const E=()=>e.jsxs(A,{children:[e.jsx("title",{children:"Adealo - AI Sales Assistant | Automate Demos & Support"}),e.jsx("meta",{name:"description",content:"Turn website traffic into qualified pipeline with AI. Engage visitors instantly, book demos automatically, and handle support conversations. No code required."}),e.jsx("meta",{name:"keywords",content:"AI sales assistant, automated demos, customer support AI, lead qualification, visitor engagement, booking automation, sales automation"}),e.jsx("meta",{property:"og:title",content:"Adealo - Turn Traffic into Pipeline"}),e.jsx("meta",{property:"og:description",content:"AI engages visitors instantly, books demos automatically. Live on your site in minutes."}),e.jsx("meta",{property:"og:image",content:"/og-image.png"}),e.jsx("meta",{property:"og:type",content:"website"}),e.jsx("meta",{property:"og:url",content:"https://adealo.com"}),e.jsx("script",{type:"application/ld+json",children:JSON.stringify({"@context":"https://schema.org","@type":"SoftwareApplication",name:"Adealo",applicationCategory:"BusinessApplication",operatingSystem:"Cloud-based",offers:{"@type":"AggregateOffer",lowPrice:"0",highPrice:"Custom",priceCurrency:"USD"},description:"AI-powered sales assistant that books demos and handles support automatically",author:{"@type":"Organization",name:"Adealo",url:"https://adealo.com"}})})]}),N=({size:a=28,dark:s=!1})=>{const i=s?"/Emblem.png":"/adealo_logo.svg";return e.jsx("img",{src:i,width:a,height:a,alt:"Adealo",style:{display:"block",objectFit:"contain"}})},I=()=>{const[a,s]=r.useState(!1),[i,n]=r.useState(!1);return r.useEffect(()=>{const t=()=>n(window.scrollY>20);return window.addEventListener("scroll",t),()=>window.removeEventListener("scroll",t)},[]),e.jsxs("nav",{className:`navbar_component ${i?"scrolled":""}`,children:[e.jsx("div",{className:"navbar_container",children:e.jsxs("div",{className:"navbar-content",children:[e.jsx("div",{className:"logo-wrapper",children:e.jsx("a",{href:"/",className:"navbar_logo-link",children:e.jsx(N,{size:32,dark:!1})})}),e.jsx("div",{className:"navbar-links desktop-only",children:e.jsxs("div",{className:"nav-link-wrapper",children:[e.jsx("a",{href:"#product",className:"navbar-link",children:"Product"}),e.jsx("a",{href:"#dashboard",className:"navbar-link",children:"Dashboard"}),e.jsx("a",{href:"#features",className:"navbar-link",children:"Features"}),e.jsx("a",{href:"#pricing",className:"navbar-link",children:"Pricing"})]})}),e.jsxs("div",{className:"navbar_button-wrapper desktop-only",children:[e.jsx("a",{href:"/login",className:"navbar-link",style:{marginRight:"16px",fontSize:"14px",fontWeight:500},children:"Log in"}),e.jsx("a",{href:"/signup",className:"btn-nav-primary",children:"Get Started"})]}),e.jsx("div",{className:"navbar_menu-button",onClick:()=>s(!a),children:e.jsxs("div",{className:"menu-icon",children:[e.jsx("div",{className:"menu-icon_line-top"}),e.jsx("div",{className:"menu-icon_line-middle"}),e.jsx("div",{className:"menu-icon_line-bottom"})]})})]})}),a&&e.jsxs("div",{className:"mobile-menu-dropdown",children:[e.jsx("a",{href:"#product",onClick:()=>s(!1),children:"Product"}),e.jsx("a",{href:"#dashboard",onClick:()=>s(!1),children:"Dashboard"}),e.jsx("a",{href:"#features",onClick:()=>s(!1),children:"Features"}),e.jsx("a",{href:"#pricing",onClick:()=>s(!1),children:"Pricing"}),e.jsx("a",{href:"/login",className:"mobile-link",onClick:()=>s(!1),children:"Log in"}),e.jsx("div",{className:"mobile-cta-group",children:e.jsx("a",{href:"/signup",className:"btn btn-primary btn-wide",children:"Get Started"})})]})]})},k=()=>e.jsxs("div",{className:"typing-indicator",children:[e.jsx("span",{}),e.jsx("span",{}),e.jsx("span",{})]}),T=()=>{const[a,s]=r.useState("sales"),i=r.useRef(null),[n,t]=r.useState(!1),d=[{role:"agent",text:`Hey 👋
Are you looking at Adealo for sales, support, or both?`},{role:"user",text:"Mostly sales, but support too."},{role:"agent",text:`Got it.
Roughly how big is your team?`},{role:"user",text:"Around 20 people."},{role:"agent",text:`Perfect! Teams that size use Adealo to:
– Engage visitors automatically
– Answer pricing & product questions
– Book demos without follow-up

What’s the main goal right now?`,type:"options",options:["Increase demos","Reduce questions","Both"]},{role:"user",text:"Both."},{role:"agent",text:`Makes sense.

Want me to book a quick demo?
20 minutes, no slides.`},{role:"user",text:"Sure."},{role:"agent",text:`Great.
What’s the best work email for the invite?`},{role:"user",text:"alex@company.com"},{role:"agent",text:`Thanks.
Pick a time 👇`,type:"calendar"},{role:"user",text:"Tomorrow at 14:30"},{role:"agent",text:`Booked ✅
Calendar invite sent to alex@company.com.`},{role:"system",text:`Qualified lead
Team size: 20
Use case: Sales + Support
Page: Pricing
Demo booked → HubSpot deal created`}],w=[{role:"agent",text:"Hi there! I’m Adealo. How can I help you today?"},{role:"user",text:"I’m getting a 403 error when hitting the bulk export API."},{role:"agent",text:"I can help with that. Are you using the v1 or v2 endpoint?"},{role:"user",text:"v2. My API key has admin permissions."},{role:"agent",text:"I see. 403 errors usually imply a scope issue, even with admin keys. Since this requires checking your specific account logs, let me loop in a technical specialist."},{role:"system-event",text:"Johanna has joined the chat"},{role:"human",text:`Hi! Johanna here @ Support 👋
I see you're hitting 403s on v2. I'm checking your token scopes now... Ah, looks like the "export:read" scope is missing from your generated key.`}],[v,f]=r.useState(d),[j,l]=r.useState([d[0]]),[m,h]=r.useState(0),[g,y]=r.useState("Adealo AI Agent");r.useEffect(()=>{h(0),y("Adealo AI Agent"),t(!1),a==="sales"?(f(d),l([d[0]])):(f(w),l([w[0]]))},[a]);const x=()=>{i.current&&setTimeout(()=>{i.current&&i.current.scrollTo({top:i.current.scrollHeight,behavior:"smooth"})},50)};return r.useEffect(()=>{let o;if(m<v.length-1){const u=m+1,c=v[u],p=c.role==="agent"||c.role==="human",S=p?c.text&&c.text.length>50?1500:1e3:600,z=c.role.includes("system")?1200:1e3;return p?o=setTimeout(()=>{t(!0),x(),setTimeout(()=>{t(!1),l(b=>[...b,c]),h(b=>b+1),a==="support"&&c.role==="human"&&y("Johanna @ Support"),setTimeout(x,100)},S)},z):o=setTimeout(()=>{l(b=>[...b,c]),h(b=>b+1),setTimeout(x,100)},z),()=>clearTimeout(o)}else{const u=setTimeout(()=>{s(c=>c==="sales"?"support":"sales")},6e3);return()=>clearTimeout(u)}},[m,v,a]),e.jsxs("div",{className:"demo-visual-wrapper reveal-on-scroll",children:[e.jsxs("div",{className:"chat-widget-mock glass-card",children:[e.jsxs("div",{className:`widget-header ${a==="support"&&g.includes("Johanna")?"header-human":""}`,children:[e.jsxs("div",{className:"flex-center gap-2",children:[a==="support"&&g.includes("Johanna")?e.jsx("div",{className:"avatar-human",children:"J"}):e.jsx(N,{size:18,dark:!0}),e.jsxs("div",{className:"agent-meta",children:[e.jsx("span",{className:"eyebrow-small",style:{color:"white",opacity:.9,fontWeight:700,fontSize:"13px",display:"block",lineHeight:1},children:g}),e.jsx("span",{className:"scenario-label",children:a==="sales"?"Sales Bot":"Support Handoff"})]})]}),e.jsxs("div",{className:"status-indicator",children:[e.jsx("span",{className:"pulse-dot-green"})," Live demo"]})]}),e.jsxs("div",{className:"chat-body",ref:i,children:[j.map((o,u)=>o.role==="system-event"?e.jsx("div",{className:"system-event-message",children:e.jsx("span",{children:o.text})},u):o.role==="system"?e.jsx("div",{className:"chat-bubble-container system",children:e.jsxs("div",{className:"system-note",children:[e.jsx("div",{className:"note-label",children:"Internal Note"}),e.jsx("div",{className:"system-note-content",children:o.text.split(`
`).map((c,p)=>e.jsx("div",{children:c},p))})]})},u):e.jsx("div",{className:`chat-bubble-container ${o.role==="human"?"agent":o.role}`,children:e.jsxs("div",{className:`chat-bubble ${o.role==="human"?"agent human":o.role}`,children:[o.text&&o.text.split(`
`).map((c,p)=>e.jsx("div",{style:{minHeight:c===""?8:"auto"},children:c},p)),o.type==="calendar"&&e.jsxs("div",{className:"chat-options vertical",children:[e.jsx("div",{className:"chat-option-btn",children:"Tomorrow · 10:00"}),e.jsx("div",{className:"chat-option-btn",children:"Tomorrow · 14:30"}),e.jsx("div",{className:"chat-option-btn",children:"Thursday · 09:00"})]}),o.type==="options"&&o.options&&e.jsx("div",{className:"chat-options",children:o.options.map((c,p)=>e.jsx("div",{className:"chat-option-btn",children:c},p))})]})},u)),n&&e.jsx("div",{className:"chat-bubble-container agent",children:e.jsx("div",{className:"chat-bubble agent",style:{padding:"12px 18px"},children:e.jsx(k,{})})})]}),e.jsxs("div",{className:"chat-input-mock",children:[e.jsx("span",{children:"Type your message..."}),e.jsx("div",{className:"send-icon",children:"↗"})]})]}),e.jsx("div",{className:"glow-behind-demo"})]})},C=()=>{const[a,s]=r.useState({x:0,y:0});return r.useEffect(()=>{const i=n=>{const t=(n.clientX/window.innerWidth-.5)*7,d=(n.clientY/window.innerHeight-.5)*7;s({x:t,y:d})};return window.addEventListener("mousemove",i),()=>window.removeEventListener("mousemove",i)},[]),e.jsx("header",{id:"hero",className:"hero_section",children:e.jsxs("div",{className:"hero_container",children:[e.jsxs("div",{className:"hero_content reveal-on-scroll",children:[e.jsxs("div",{className:"hero-badge",children:[e.jsx("span",{className:"pulse-dot"})," For modern revenue teams"]}),e.jsx("h1",{className:"heading-style-h1",children:"Turn traffic into qualified pipeline."}),e.jsx("p",{children:"AI engages visitors instantly, books demos automatically, and handles support conversations."}),e.jsxs("div",{className:"hero-cta-group",children:[e.jsx("a",{href:"/signup",className:"btn-primary large pulse-hover",children:"Get Started"}),e.jsx("a",{href:"#features",className:"btn-secondary large",children:"See demo"})]}),e.jsxs("div",{className:"setup-assurance",children:[e.jsx("svg",{width:"14",height:"14",viewBox:"0 0 24 24",fill:"none",stroke:"#10b981",strokeWidth:"2",children:e.jsx("path",{d:"M20 6L9 17l-5-5"})}),e.jsx("span",{children:"Live in minutes • No code required"})]})]}),e.jsx("div",{className:"hero_visual",children:e.jsx("div",{className:"chat-perspective-wrapper",style:{transform:`translate(${a.x}px, ${a.y}px)`},children:e.jsx(T,{})})})]})})},M=()=>{const[a,s]=r.useState(0),i=[{id:0,title:"Proactive Engagement",desc:"AI starts conversations automatically to help visitors instantly.",icon:t=>e.jsxs("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:t?"#2563eb":"currentColor",strokeWidth:"2",children:[e.jsx("path",{d:"M15 12a3 3 0 11-6 0 3 3 0 016 0z"}),e.jsx("path",{d:"M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"})]})},{id:1,title:"Smart Qualify",desc:"AI understands intent, asks questions, and books demos on the spot.",icon:t=>e.jsxs("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:t?"#2563eb":"currentColor",strokeWidth:"2",children:[e.jsx("path",{d:"M9 11l3 3L22 4"}),e.jsx("path",{d:"M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"})]})},{id:2,title:"Handover",desc:"Seamless handoff to sales or support — with full conversation history.",icon:t=>e.jsx("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:t?"#2563eb":"currentColor",strokeWidth:"2",children:e.jsx("path",{d:"M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z"})})}],n=t=>{switch(t){case 0:return e.jsxs("div",{className:"viz-container viz-proactive active",children:[e.jsxs("div",{className:"viz-overlay",children:[e.jsx("div",{className:"viz-visitor-pulse"}),e.jsxs("div",{className:"viz-visitor-card",children:[e.jsx("div",{className:"viz-visitor-avatar",children:"👤"}),e.jsxs("div",{className:"viz-visitor-text",children:[e.jsx("div",{className:"viz-visitor-line l1"}),e.jsx("div",{className:"viz-visitor-line l2"})]})]}),e.jsxs("div",{className:"viz-ai-bubble",children:[e.jsx("div",{className:"viz-ai-greeting",children:"Hi! 👋"}),e.jsx("div",{className:"viz-ai-typing",children:e.jsx(k,{})})]})]}),e.jsx("div",{className:"viz-caption",children:"Visitors are greeted instantly"})]});case 1:return e.jsxs("div",{className:"viz-container viz-qualify active",children:[e.jsxs("div",{className:"viz-flow-steps",children:[e.jsxs("div",{className:"viz-step",children:[e.jsx("div",{className:"viz-step-icon",children:e.jsxs("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"white",strokeWidth:"1.5",children:[e.jsx("path",{d:"M2 12L12 2l10 10"}),e.jsx("path",{d:"M12 2v20M2 12h20"}),e.jsx("circle",{cx:"12",cy:"12",r:"6"})]})}),e.jsx("div",{className:"viz-step-text",children:"Intent detected"})]}),e.jsx("div",{className:"viz-step-arrow",children:"→"}),e.jsxs("div",{className:"viz-step",children:[e.jsx("div",{className:"viz-step-icon",children:e.jsxs("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"white",strokeWidth:"1.5",children:[e.jsx("path",{d:"M12 3a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"}),e.jsx("path",{d:"M19 10v2a7 7 0 0 1-14 0v-2"}),e.jsx("line",{x1:"12",y1:"19",x2:"12",y2:"23"}),e.jsx("line",{x1:"8",y1:"23",x2:"16",y2:"23"})]})}),e.jsx("div",{className:"viz-step-text",children:"Smart questions"})]}),e.jsx("div",{className:"viz-step-arrow",children:"→"}),e.jsxs("div",{className:"viz-step",children:[e.jsx("div",{className:"viz-step-icon",children:e.jsxs("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"white",strokeWidth:"1.5",children:[e.jsx("path",{d:"M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"}),e.jsx("circle",{cx:"12",cy:"12",r:"5"}),e.jsx("path",{d:"M12 17l-1 4h2l-1-4"})]})}),e.jsx("div",{className:"viz-step-text",children:"Demo booked"})]})]}),e.jsxs("div",{className:"viz-qualify-result",children:[e.jsx("div",{className:"viz-result-check",children:"✓"}),e.jsxs("div",{className:"viz-result-text",children:["Qualified lead in ",e.jsx("span",{children:"30s"})]})]})]});case 2:return e.jsxs("div",{className:"viz-container viz-handover active",children:[e.jsxs("div",{className:"viz-transfer-lines",children:[e.jsx("div",{className:"viz-transfer-line"}),e.jsx("div",{className:"viz-transfer-point"})]}),e.jsxs("div",{className:"viz-transfer-icons",children:[e.jsxs("div",{className:"viz-icon-wrapper",children:[e.jsx("img",{src:"/White_logo_minimized.svg",alt:"AI",className:"viz-icon ai",style:{width:"60px",height:"60px",objectFit:"contain"}}),e.jsx("div",{className:"viz-icon-label",children:"AI"})]}),e.jsx("div",{className:"viz-transfer-arrow",children:"→"}),e.jsxs("div",{className:"viz-icon-wrapper",children:[e.jsx("div",{className:"viz-icon human",style:{display:"flex",alignItems:"center",justifyContent:"center"},children:e.jsxs("svg",{width:"32",height:"32",viewBox:"0 0 24 24",fill:"none",stroke:"#10b981",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",children:[e.jsx("path",{d:"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"}),e.jsx("circle",{cx:"12",cy:"7",r:"4"})]})}),e.jsx("div",{className:"viz-icon-label",children:"Rep"})]})]}),e.jsxs("div",{className:"viz-history",children:[e.jsx("div",{className:"viz-history-item"}),e.jsx("div",{className:"viz-history-item"}),e.jsx("div",{className:"viz-history-item"}),e.jsx("div",{className:"viz-history-label",children:"Full Context"})]})]});default:return null}};return e.jsx("section",{id:"features",className:"features_section",children:e.jsxs("div",{className:"features_container",children:[e.jsxs("div",{className:"features-header reveal-on-scroll",children:[e.jsx("h2",{children:"Capture. Qualify. Unify."}),e.jsx("p",{children:"Proactive AI that turns visitors into qualified pipeline."})]}),e.jsxs("div",{className:"features-tabs_component reveal-on-scroll",children:[e.jsx("div",{className:"tabs-nav",children:i.map((t,d)=>e.jsxs("button",{className:`tab-btn ${a===t.id?"active":""}`,onClick:()=>s(t.id),children:[e.jsx("div",{className:"tab-icon",children:t.icon(a===t.id)}),e.jsxs("div",{className:"tab-text",children:[e.jsx("div",{className:"tab-title",children:t.title}),e.jsx("div",{className:"tab-desc",children:t.desc})]})]},t.id))}),e.jsx("div",{className:"tab-visual-wrapper tab-panel-wrapper",children:n(a)})]})]})})},O=()=>{const[a,s]=r.useState("sales"),[i,n]=r.useState([]),[t,d]=r.useState("Adealo AI"),[w,v]=r.useState(!1),f=r.useRef(null),j={sales:[{role:"visitor",text:"Does the Enterprise plan include SSO?"},{role:"ai",text:"Yes, SAML SSO is included in Enterprise, along with audit logs and dedicated success manager."},{role:"visitor",text:"Great. We have 500+ employees so security is key."},{role:"system-note",text:`Enterprise Intent Detected
Company Size: 500+
Action: Route to Sales`},{role:"system-event",text:"Sarah @ Sales joined"},{role:"sales",text:"Hi there! Sarah from Sales. I can set up a custom quote for your 500 seats. Are you free Tuesday?"}],support:[{role:"visitor",text:'My webhook isn’t firing on the "user.created" event.'},{role:"ai",text:'I can help. Have you checked the "Events" log in your dashboard to see if it failed?'},{role:"visitor",text:'Yeah, it says "500 Internal Server Error".'},{role:"system-note",text:`Technical Issue Identified
Error: 500 Series
Action: Route to Engineering Support`},{role:"system-event",text:"Alex @ Eng joined"},{role:"support",text:"Hey, Alex here. I’m looking at the logs. It seems like a payload format issue. One sec."}]};return r.useEffect(()=>{let l=!0,m=0;const h=j[a];n([h[0]]),d("Adealo AI");const g=()=>{f.current&&setTimeout(()=>{f.current&&(f.current.scrollTop=f.current.scrollHeight)},50)},y=()=>{if(!l)return;if(m>=h.length-1){setTimeout(()=>{l&&s(p=>p==="sales"?"support":"sales")},6e3);return}m++;const x=h[m],o=["ai","sales","support"].includes(x.role),u=o?x.text.length*35+1400:1500;o?setTimeout(()=>{l&&(v(!0),g(),setTimeout(()=>{l&&(v(!1),n(p=>[...p,x]),x.role==="sales"&&d("Sarah @ Sales"),x.role==="support"&&d("Alex @ Eng"),g(),y())},u))},1200):setTimeout(()=>{l&&(n(p=>[...p,x]),x.role==="system-event"&&(x.text.includes("Sales")&&d("Sarah joined"),x.text.includes("Eng")&&d("Alex joined")),g(),y())},o?0:2500)};return setTimeout(y,2e3),()=>{l=!1}},[a]),e.jsxs("div",{className:"live-dashboard-bg",children:[e.jsxs("div",{className:"dash-nav-rail",children:[e.jsx("div",{className:"dash-icon active"}),e.jsx("div",{className:"dash-icon"}),e.jsx("div",{className:"dash-icon"}),e.jsx("div",{className:"dash-icon bottom"})]}),e.jsxs("div",{className:"dash-list-col",children:[e.jsx("div",{className:"dash-search-bar"}),e.jsxs("div",{className:"dash-thread-item active",children:[e.jsx("div",{className:"dt-avatar bg-1",children:"V"}),e.jsxs("div",{className:"dt-lines",children:[e.jsx("div",{className:"dt-l1"}),e.jsx("div",{className:"dt-l2"})]})]}),e.jsxs("div",{className:"dash-thread-item i2",children:[e.jsx("div",{className:"dt-avatar bg-2",children:"SI"}),e.jsxs("div",{className:"dt-lines",children:[e.jsx("div",{className:"dt-l1"}),e.jsx("div",{className:"dt-l2"})]})]}),e.jsxs("div",{className:"dash-thread-item i3",children:[e.jsx("div",{className:"dt-avatar bg-3",children:"GS"}),e.jsxs("div",{className:"dt-lines",children:[e.jsx("div",{className:"dt-l1"}),e.jsx("div",{className:"dt-l2"})]})]})]}),e.jsxs("div",{className:"dash-chat-col",children:[e.jsxs("div",{className:"dash-chat-header",children:[e.jsxs("div",{className:"flex-center gap-2",children:[e.jsx("div",{className:"dc-title",children:"Visitor #3332"}),e.jsx("div",{className:"scenario-label",style:{fontSize:"11px",opacity:.6,fontWeight:500,textTransform:"none",letterSpacing:"0"},children:t})]}),e.jsxs("div",{className:"dc-actions",children:[e.jsx("div",{className:"dc-btn"}),e.jsx("div",{className:"dc-btn primary"})]})]}),e.jsxs("div",{className:"dash-chat-stream",ref:f,children:[i.map((l,m)=>l.role==="system-event"?e.jsx("div",{className:"system-event-message",children:e.jsx("span",{children:l.text})},m):l.role==="system-note"?e.jsx("div",{className:"chat-bubble-container system",children:e.jsxs("div",{className:"system-note",children:[e.jsx("div",{className:"note-label",children:"AI Insight"}),e.jsx("div",{className:"system-note-content",children:l.text.split(`
`).map((h,g)=>e.jsx("div",{children:h||e.jsx("br",{})},g))})]})},m):e.jsx("div",{className:`chat-bubble-container ${l.role==="visitor"?"user":"agent"}`,children:e.jsx("div",{className:`chat-bubble ${l.role==="visitor"?"user":l.role}`,children:l.text.split(`
`).map((h,g)=>e.jsx("div",{children:h||e.jsx("br",{})},g))})},m)),w&&e.jsx("div",{className:"chat-bubble-container agent",children:e.jsx("div",{className:"chat-bubble agent",style:{padding:"12px 18px"},children:e.jsx(k,{})})})]}),e.jsxs("div",{className:"dash-composer",children:[e.jsx("div",{className:"dc-input"}),e.jsx("div",{className:"dc-send"})]})]}),e.jsxs("div",{className:"dash-info-col",children:[e.jsx("div",{className:"di-section s1"}),e.jsx("div",{className:"di-section s2"}),e.jsx("div",{className:"di-section s3"})]})]})},q=()=>e.jsx("section",{id:"dashboard",className:"section section-dark section-dashboard",children:e.jsxs("div",{className:"container",children:[e.jsxs("div",{className:"center mb-60 reveal-on-scroll",children:[e.jsxs("h2",{className:"dashboard-hero-title",children:["Unified inbox for",e.jsx("br",{}),"revenue teams."]}),e.jsx("p",{className:"lead-text max-w-600 center-x text-subtle",children:"Adealo brings sales and support into a single workspace so nothing slips through the cracks."})]}),e.jsxs("div",{className:"dashboard-visual-container reveal-on-scroll",children:[e.jsxs("div",{className:"browser-frame safari-style",children:[e.jsxs("div",{className:"safari-header",children:[e.jsxs("div",{className:"safari-controls",children:[e.jsx("span",{className:"s-dot close"}),e.jsx("span",{className:"s-dot min"}),e.jsx("span",{className:"s-dot max"})]}),e.jsxs("div",{className:"safari-url-bar",children:[e.jsx("svg",{width:"10",height:"10",viewBox:"0 0 24 24",fill:"currentColor",style:{color:"#999"},children:e.jsx("path",{d:"M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15v-2h2v2h-2zm0-10v6h2V7h-2z"})}),e.jsx("span",{children:"adealo.com/inbox"})]}),e.jsx("div",{className:"safari-right"})]}),e.jsx("div",{className:"video-placeholder",children:e.jsx(O,{})})]}),e.jsx("div",{className:"glow-dashboard"})]})]})}),D=()=>{const[a,s]=r.useState(0),i=[{id:0,title:"For Sales Teams",icon:"⚡️",headline:"Turn intent into booked demos",subhead:"AI qualifies visitors in real time and schedules meetings instantly.",metric:"38%",metricLabel:"More demos",visual:"calendar",cta:"See how →"},{id:1,title:"For Support",icon:"🛡",headline:"Tickets deflected",subhead:"Resolve common questions instantly and route complex issues with full context.",metric:"43%",metricLabel:"Tickets deflected",visual:"ticket",cta:"See how →"},{id:2,title:"For Revenue Ops",icon:"🔗",headline:"Conversation continuity.",subhead:"Every interaction logged, traced, and unified across sales and support.",metric:"100%",metricLabel:"Context retained",visual:"handoff",cta:"See how →"}],n=t=>t==="calendar"?e.jsxs("div",{className:"outcome-visual calendar",children:[e.jsxs("div",{className:"outcome-cal-frame",children:[e.jsxs("div",{className:"outcome-cal-header",children:[e.jsxs("div",{className:"outcome-cal-dots",children:[e.jsx("span",{}),e.jsx("span",{}),e.jsx("span",{})]}),e.jsx("div",{className:"outcome-cal-date",children:"MON"})]}),e.jsxs("div",{className:"outcome-cal-body",children:[e.jsxs("div",{className:"outcome-cal-slot booked",children:[e.jsx("div",{className:"outcome-cal-time",children:"10:00 AM"}),e.jsx("div",{className:"outcome-cal-tag",children:"Demo booked"})]}),e.jsx("div",{className:"outcome-cal-slot free",children:e.jsx("div",{className:"outcome-cal-time",children:"11:00 AM"})}),e.jsxs("div",{className:"outcome-cal-slot booked",children:[e.jsx("div",{className:"outcome-cal-time",children:"2:00 PM"}),e.jsx("div",{className:"outcome-cal-tag",children:"Demo booked"})]})]})]}),e.jsx("div",{className:"outcome-cal-check",children:"✓"})]}):t==="ticket"?e.jsxs("div",{className:"outcome-visual ticket",children:[e.jsxs("div",{className:"outcome-ticket-stack",children:[e.jsxs("div",{className:"outcome-ticket-card resolved",children:[e.jsx("div",{className:"outcome-ticket-icon",children:"✓"}),e.jsx("div",{className:"outcome-ticket-text",children:"Where is my API key?"})]}),e.jsxs("div",{className:"outcome-ticket-card resolved",children:[e.jsx("div",{className:"outcome-ticket-icon",children:"✓"}),e.jsx("div",{className:"outcome-ticket-text",children:"How to upgrade plan?"})]}),e.jsxs("div",{className:"outcome-ticket-card active",children:[e.jsx("div",{className:"outcome-ticket-icon",children:"•"}),e.jsx("div",{className:"outcome-ticket-text",children:"Webhook 403 error"})]})]}),e.jsxs("div",{className:"outcome-ticket-ai",children:[e.jsx("img",{src:"/White_logo_minimized.svg",alt:"AI",className:"outcome-ticket-ai-icon",style:{width:"24px",height:"24px"}}),e.jsx("div",{className:"outcome-ticket-ai-text",children:"AI Resolved 52% of tickets"})]})]}):e.jsx("div",{className:"outcome-visual handoff",children:e.jsxs("div",{className:"outcome-handoff-container",children:[e.jsx("div",{className:"outcome-handoff-line"}),e.jsxs("div",{className:"outcome-handoff-points",children:[e.jsx("div",{className:"outcome-handoff-point ai"}),e.jsx("div",{className:"outcome-handoff-point transfer"}),e.jsx("div",{className:"outcome-handoff-point human"})]}),e.jsxs("div",{className:"outcome-handoff-context",children:[e.jsx("div",{className:"outcome-context-bar"}),e.jsx("div",{className:"outcome-context-bar"}),e.jsx("div",{className:"outcome-context-bar"})]})]})});return e.jsx("section",{id:"product",className:"section section-outcomes section-dark",children:e.jsxs("div",{className:"container",children:[e.jsx("div",{className:"outcomes-header reveal-on-scroll",children:e.jsx("h2",{children:"Real results for revenue teams"})}),e.jsxs("div",{className:"outcomes-container reveal-on-scroll",children:[e.jsx("div",{className:"outcomes-tabs",children:i.map((t,d)=>e.jsxs("button",{className:`outcomes-tab-item ${a===d?"active":""}`,onClick:()=>s(d),children:[e.jsx("span",{className:"outcomes-tab-icon",children:t.icon}),e.jsx("span",{className:"outcomes-tab-title",children:t.title})]},d))}),e.jsx("div",{className:"outcomes-content-wrapper",children:e.jsxs("div",{className:"outcomes-content",children:[e.jsxs("div",{className:"outcomes-details",children:[e.jsxs("div",{className:"outcomes-metric",children:[e.jsx("span",{className:"outcomes-metric-value",children:i[a].metric}),e.jsx("span",{className:"outcomes-metric-label",children:i[a].metricLabel})]}),e.jsx("h3",{className:"outcomes-headline",children:i[a].headline}),e.jsx("p",{className:"outcomes-subhead",children:i[a].subhead}),e.jsx("a",{href:"/signup",className:"outcomes-cta",children:i[a].cta})]}),e.jsx("div",{className:"outcomes-visual-wrapper",children:e.jsx("div",{className:"outcomes-visual-content",children:n(i[a].visual)})})]})})]})]})})},F=()=>{const a=[{name:"HubSpot",file:"HubSpot.svg"},{name:"Slack",file:"Slack.svg"},{name:"Gmail",file:"Gmail.svg"},{name:"Microsoft",file:"Microsoft.svg"},{name:"Calendly",file:"Calendly.svg"}];return e.jsx("section",{id:"integrations",className:"section section-integrations",children:e.jsxs("div",{className:"container center",children:[e.jsx("h2",{className:"mb-40 reveal-on-scroll",children:"Native integrations"}),e.jsx("div",{className:"integrations-grid max-w-1000 center-x reveal-on-scroll",children:a.map((s,i)=>e.jsx("div",{className:"integration-item",style:{animationDelay:`${i*.1}s`},children:e.jsx("div",{className:"integration-logo-wrapper",children:e.jsx("img",{src:`/assets/${s.file}`,alt:`${s.name} logo`,className:"integration-logo-svg"})})},s.name))})]})})},R=()=>{const[a,s]=r.useState(null),i=[{q:"How fast can I get Adealo live?",a:"Minutes. Add one line of code, connect your calendar, and you're live."},{q:"Does it book meetings directly into my calendar?",a:"Yes. Native Google Calendar and Outlook sync—no back-and-forth."},{q:"What happens when a human is needed?",a:"Adealo hands off instantly to your team with full conversation context."},{q:"Why not just use live chat or ticketing tools?",a:"They require humans to be online. Adealo is proactive and always on."},{q:"How does this help my team?",a:"Adealo handles repetitive conversations so your team focuses on high-value work."}];return e.jsx("section",{className:"section section-faq",children:e.jsxs("div",{className:"container",children:[e.jsx("div",{className:"center mb-60 reveal-on-scroll",children:e.jsx("h2",{children:"Common questions"})}),e.jsx("div",{className:"faq-list max-w-800 center-x reveal-on-scroll",children:i.map((n,t)=>e.jsxs("div",{className:`faq-item card ${a===t?"open":""}`,onClick:()=>s(a===t?null:t),children:[e.jsxs("div",{className:"faq-question",children:[e.jsx("span",{className:"faq-q-text",children:n.q}),e.jsx("span",{className:"faq-icon-wrapper",children:e.jsx("span",{className:"faq-icon",children:a===t?"−":"+"})})]}),e.jsx("div",{className:"faq-answer-wrapper",children:e.jsx("div",{className:"faq-answer-inner",children:n.a})})]},t))})]})})},_=()=>{const[a,s]=r.useState(!0);return e.jsxs("div",{className:"pricing_section",id:"pricing",children:[e.jsxs("div",{className:"pricing-header reveal-on-scroll",children:[e.jsx("h2",{children:"Pricing that scales"}),e.jsxs("div",{className:"pricing-toggle-wrapper",children:[e.jsx("span",{className:`toggle-label ${a?"":"active"}`,children:"Monthly"}),e.jsx("button",{className:`toggle-switch ${a?"on":"off"}`,onClick:()=>s(!a),"aria-label":"Toggle annual billing",children:e.jsx("div",{className:"toggle-thumb"})}),e.jsxs("span",{className:`toggle-label ${a?"active":""}`,children:["Yearly ",e.jsx("span",{className:"discount-badge",children:"Best value"})]})]})]}),e.jsxs("div",{className:"pricing-grid reveal-on-scroll",children:[e.jsxs("div",{className:"pricing-card",children:[e.jsx("div",{className:"p-plan",children:"Starter"}),e.jsxs("div",{className:"p-price",children:["$0",e.jsx("span",{children:"/mo"})]}),e.jsx("p",{className:"p-desc",children:"Perfect for small sites testing the waters."}),e.jsxs("ul",{className:"p-features",children:[e.jsx("li",{className:"feature-item",children:"Up to 500 visitors/mo"}),e.jsx("li",{className:"feature-item",children:"Basic Chatbot"}),e.jsx("li",{className:"feature-item",children:"Email Support"})]}),e.jsx("a",{href:"/signup",className:"btn-outline-dark",children:"Get started"})]}),e.jsxs("div",{className:"pricing-card popular",children:[e.jsx("div",{className:"popular-badge",children:"Most Popular"}),e.jsx("div",{className:"p-plan",children:"Growth"}),e.jsxs("div",{className:"p-price",children:["$",a?"63":"79",e.jsx("span",{children:"/mo"})]}),e.jsx("p",{className:"p-desc",children:"For growing teams needing automation."}),e.jsxs("ul",{className:"p-features",children:[e.jsx("li",{className:"feature-item highlight",children:"Up to 10,000 visitors/mo"}),e.jsx("li",{className:"feature-item",children:"Advanced Qualification"}),e.jsx("li",{className:"feature-item",children:"Calendar Integration"}),e.jsx("li",{className:"feature-item",children:"Slack Alerts"})]}),e.jsx("a",{href:"/signup",className:"btn-primary-glow",children:"Get started"})]}),e.jsxs("div",{className:"pricing-card",children:[e.jsx("div",{className:"p-plan",children:"Enterprise"}),e.jsx("div",{className:"p-price",children:"Custom"}),e.jsx("p",{className:"p-desc",children:"For organizations requiring advanced security and control."}),e.jsxs("ul",{className:"p-features",children:[e.jsx("li",{className:"feature-item",children:"Unlimited visitors"}),e.jsx("li",{className:"feature-item",children:"Dedicated Success Manager"}),e.jsx("li",{className:"feature-item",children:"Custom AI Training"}),e.jsx("li",{className:"feature-item",children:"SSO & Audit Logs"})]}),e.jsx("a",{href:"/contact",className:"btn-outline-dark",children:"Contact Sales"})]})]})]})},H=()=>e.jsx("section",{className:"section section-cta-white",children:e.jsx("div",{className:"container-fluid-cta reveal-on-scroll",children:e.jsxs("div",{className:"cta-glass-box",children:[e.jsx("div",{className:"cta-inner-glow"}),e.jsxs("div",{className:"cta-content-wrapper",children:[e.jsxs("div",{className:"cta-text",children:[e.jsx("h2",{children:"Turn traffic into pipeline."}),e.jsx("p",{style:{color:"rgba(255,255,255,0.7)",fontSize:"18px",marginTop:"8px"},children:"Start free — no card needed."})]}),e.jsx("div",{className:"cta-buttons",children:e.jsx("a",{href:"/signup",className:"button is-white btn-xl",children:"Get Started Now"})}),e.jsx("div",{className:"trust-text",style:{color:"rgba(255,255,255,0.5)",marginTop:"16px",fontSize:"14px"},children:"14-day trial · Cancel anytime"})]})]})})}),Y=()=>e.jsxs("footer",{className:"footer_component",children:[e.jsxs("div",{className:"footer-content",children:[e.jsxs("div",{className:"f-col brand",children:[e.jsx(N,{size:24,dark:!0}),e.jsx("p",{children:"© 2026 Adealo"})]}),e.jsxs("div",{className:"f-col",children:[e.jsx("h4",{children:"Product"}),e.jsx("a",{href:"#features",children:"Features"}),e.jsx("a",{href:"#integrations",children:"Integrations"}),e.jsx("a",{href:"#pricing",children:"Pricing"})]}),e.jsxs("div",{className:"f-col",children:[e.jsx("h4",{children:"Comparisons"}),e.jsx("a",{href:"/pricing",children:"vs Intercom"}),e.jsx("a",{href:"/pricing",children:"vs Drift"}),e.jsx("a",{href:"/pricing",children:"vs Zendesk"})]}),e.jsxs("div",{className:"f-col",children:[e.jsx("h4",{children:"Company"}),e.jsx("a",{href:"#product",children:"About"}),e.jsx("a",{href:"/contact",children:"Careers"}),e.jsx("a",{href:"/contact",children:"Contact"})]})]}),e.jsx("div",{className:"footer-bottom-row",children:e.jsxs("div",{className:"legal-group",children:[e.jsx("a",{href:"/privacy.html",children:"Privacy"}),e.jsx("a",{href:"/terms.html",children:"Terms"}),e.jsx("a",{href:"/dpa.html",children:"DPA"})]})})]}),G=()=>(r.useEffect(()=>{const a=new IntersectionObserver(i=>{i.forEach(n=>{n.isIntersecting&&n.target.classList.add("visible")})},{threshold:.1}),s=document.querySelectorAll(".reveal-on-scroll");return s.forEach(i=>a.observe(i)),()=>s.forEach(i=>a.unobserve(i))},[]),e.jsxs("div",{className:"app-shell",children:[e.jsx(E,{}),e.jsx(I,{}),e.jsxs("main",{children:[e.jsx(C,{}),e.jsx(D,{}),e.jsx(M,{}),e.jsx(q,{}),e.jsx(F,{}),e.jsx(R,{}),e.jsx(_,{}),e.jsx(H,{})]}),e.jsx(Y,{}),e.jsx("style",{children:`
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
      `})]}));export{G as default};
