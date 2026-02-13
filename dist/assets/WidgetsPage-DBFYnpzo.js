import{r as i,j as e}from"./vendor-react-DyFI-VQY.js";import{B as r,a as ue,y as Ae,o as We,D as Ee,p as De,q as Ie,z as Le,r as N,v as H,A as Fe}from"./index-rKo8NjS5.js";import{g as Pe,d as Me,u as xe,a as _e}from"./widgets-a6U7xgVV.js";import{s as Re}from"./vendor-firebase-firestore-p7DuI5_F.js";import{C as _,a as Z,b as ee,c as te,d as se,f as ae}from"./card-ES8AP-wz.js";import{T as ie,a as ne,b as T,c as B}from"./tabs-BlgXg4Ul.js";import{B as X}from"./badge-C2Z4A2yf.js";import{D as oe,b as re,f as be,a as he,c as we,d as ve,e as ye}from"./dialog-LImnZcaa.js";import{R as Ue}from"./vendor-react-confetti-C50oArqK.js";import{an as ze,ao as R,J as pe,a as O,a8 as le,_ as de,ap as $e,t as He,P as ge,Q as Oe,a7 as qe,a0 as Ve}from"./vendor-lucide-Cqx4M834.js";import{d as fe}from"./widget-types-DSKOFZq1.js";import{g as Ge}from"./permissions-DxRcebw2.js";import{f as Ye}from"./stripe-BYLRaM-V.js";import{u as Qe}from"./vendor-react-router-CsYGTVLD.js";import"./vendor-firebase-core-Wj19MwNs.js";import"./vendor-firebase-app-B8hnroUa.js";import"./vendor-firebase-component-DjX-is5k.js";import"./vendor-firebase-util-BxrFEcPp.js";import"./vendor-firebase-logger-BTL5tgLx.js";import"./vendor-idb-BXWtuYvb.js";import"./vendor-firebase-app-check-Co0wLIVY.js";import"./vendor-firebase-auth-vE8dDDo3.js";import"./vendor-firebase-functions-BxTlovxs.js";import"./vendor-firebase-storage-CV71HW03.js";import"./vendor-clsx-B-dksMZM.js";import"./vendor-tailwind-merge-CESebHNu.js";import"./vendor-radix-CpArV_ew.js";import"./vendor-aria-hidden-DQ5UC2Eg.js";import"./vendor-react-remove-scroll-CvXf_qO_.js";import"./vendor-tslib-De9GV7Vy.js";import"./vendor-react-remove-scroll-bar-6WScYI45.js";import"./vendor-react-style-singleton-D02lW5s9.js";import"./vendor-get-nonce-C-Z93AgS.js";import"./vendor-use-sidecar-oPThT0AB.js";import"./vendor-use-callback-ref-DM-Y9Yzx.js";import"./vendor-floating-ui-react-dom-ChcL45yY.js";import"./vendor-floating-ui-dom-Cgs1dq_x.js";import"./vendor-floating-ui-core-D9k3uyuZ.js";import"./vendor-floating-ui-utils-DG71trTm.js";import"./vendor-class-variance-authority-5VPnzWs2.js";import"./vendor-firebase-webchannel-wrapper-XZ5L1_r1.js";import"./vendor-tween-functions-DlaBvANi.js";import"./vendor-stripe-stripe-js-CTWefMJk.js";function Je({open:u,onOpenChange:c,widget:m,onViewWidgets:v,onConfigureCoverage:h,onSendEmail:y}){const[j,p]=i.useState("embed"),[l,o]=i.useState(!1),[g,f]=i.useState(""),[b,x]=i.useState(!1),C=()=>`<script src="https://adealo.com/dist/widget.js" data-widget-id="${m.id}" async><\/script>`,q=()=>{navigator.clipboard.writeText(C()),o(!0),setTimeout(()=>o(!1),2e3)},A=()=>{y&&g&&(y(g),x(!0),setTimeout(()=>x(!1),2e3))},[V,k]=i.useState(!0),[I,w]=i.useState({width:typeof window<"u"?window.innerWidth:0,height:typeof window<"u"?window.innerHeight:0});return i.useEffect(()=>{const W=()=>{w({width:window.innerWidth,height:window.innerHeight})};window.addEventListener("resize",W);const U=setTimeout(()=>{k(!1)},5e3);return()=>{window.removeEventListener("resize",W),clearTimeout(U)}},[]),e.jsx(oe,{open:u,onOpenChange:c,children:e.jsxs(re,{className:"sm:max-w-xl",children:[V&&e.jsx(Ue,{width:I.width,height:I.height,recycle:!1,numberOfPieces:200,gravity:.15}),e.jsxs("div",{className:"py-4",children:[e.jsxs("div",{className:"text-center mb-6",children:[e.jsx("div",{className:"inline-flex items-center justify-center w-20 h-20 rounded-full bg-green-100 text-green-500 mb-4",children:e.jsx(ze,{className:"h-8 w-8"})}),e.jsx("h2",{className:"text-2xl font-bold mb-2",children:"Your widget is ready to use!"}),e.jsx("p",{className:"text-muted-foreground",children:"You can now embed it on your website or share it with your team."})]}),e.jsx("div",{className:"bg-background rounded-lg p-6 border shadow-sm",children:e.jsxs(ie,{value:j,onValueChange:p,children:[e.jsxs(ne,{className:"mb-4 w-full",children:[e.jsxs(T,{value:"embed",className:"flex-1",children:[e.jsx(R,{className:"h-4 w-4 mr-2"}),"Embed Code"]}),e.jsxs(T,{value:"email",className:"flex-1",children:[e.jsx(pe,{className:"h-4 w-4 mr-2"}),"Send to Team"]})]}),e.jsx(B,{value:"embed",className:"mt-0 min-h-[300px]",children:e.jsxs("div",{className:"space-y-4",children:[e.jsx("p",{className:"text-sm text-muted-foreground",children:"Copy and paste this code into your website to display the widget."}),e.jsxs("div",{className:"relative",children:[e.jsx("pre",{className:"p-4 bg-muted rounded-md text-xs overflow-auto max-h-[200px] whitespace-pre-wrap break-all",children:C()}),e.jsx(r,{size:"sm",variant:"outline",className:"absolute top-2 right-2",onClick:q,children:l?e.jsxs(e.Fragment,{children:[e.jsx(O,{className:"h-3 w-3 mr-1"}),"Copied"]}):e.jsxs(e.Fragment,{children:[e.jsx(le,{className:"h-3 w-3 mr-1"}),"Copy"]})})]}),e.jsxs("div",{className:"text-sm text-muted-foreground",children:[e.jsx("p",{className:"font-medium mb-1",children:"Installation Instructions:"}),e.jsxs("ol",{className:"list-decimal pl-5 space-y-1",children:[e.jsx("li",{children:"Copy the code above"}),e.jsxs("li",{children:["Paste it just before the closing ",e.jsx("code",{children:"</body>"})," tag on your website"]}),e.jsx("li",{children:"The widget will appear on your site automatically"})]})]})]})}),e.jsx(B,{value:"email",className:"mt-0 min-h-[300px]",children:e.jsxs("div",{className:"space-y-4",children:[e.jsx("p",{className:"text-sm text-muted-foreground",children:"Send the embed code to a team member who can add it to your website."}),e.jsxs("div",{className:"space-y-2",children:[e.jsx("label",{htmlFor:"email",className:"text-sm font-medium",children:"Email Address"}),e.jsxs("div",{className:"flex gap-2",children:[e.jsx("input",{id:"email",type:"email",value:g,onChange:W=>f(W.target.value),placeholder:"e.g., developer@yourcompany.com",className:"flex-1 p-2 border rounded-md bg-background"}),e.jsx(r,{onClick:A,disabled:!g||b,children:b?e.jsxs(e.Fragment,{children:[e.jsx(O,{className:"h-4 w-4 mr-1"}),"Sent"]}):e.jsxs(e.Fragment,{children:[e.jsx(pe,{className:"h-4 w-4 mr-1"}),"Send"]})})]})]}),e.jsx("div",{className:"text-sm text-muted-foreground",children:e.jsx("p",{children:"We'll send an email with the embed code and installation instructions to the specified address."})})]})})]})})]}),e.jsxs(be,{className:"flex justify-start gap-4 mt-4",children:[h&&e.jsx(r,{onClick:h,className:"gap-1",children:"Configure Coverage"}),e.jsxs(r,{onClick:v,className:"gap-1",children:[e.jsx(de,{className:"h-4 w-4"}),"View All Widgets"]}),e.jsx(r,{variant:"outline",onClick:()=>c(!1),children:"Close"})]})]})})}function Ke({widgetId:u,widgetName:c,onClose:m,onError:v}){const[h,y]=i.useState(""),[j,p]=i.useState(!0),[l,o]=i.useState(null),[g,f]=i.useState(!1),b="https://adealo.com/dist/widget.js";i.useEffect(()=>{if(p(!0),o(null),!u){o("Missing widget ID. Please select a widget first."),p(!1),v&&v();return}const C=`<script src="${b}" data-widget-id="${u}" async><\/script>`;y(C),p(!1)},[u,b]);const x=()=>{navigator.clipboard.writeText(h),f(!0),setTimeout(()=>{f(!1)},2e3)};return e.jsxs(_,{className:"w-full",children:[e.jsxs(Z,{children:[e.jsxs("div",{className:"flex items-center gap-2",children:[e.jsx(R,{className:"h-5 w-5 text-primary"}),e.jsx(ee,{children:"Widget Embed Code"})]}),e.jsxs(te,{children:['Copy this code and paste it into your website to display the "',c,'" widget']})]}),e.jsx(se,{children:j?e.jsx("div",{className:"flex justify-center items-center py-8",children:e.jsx("div",{className:"animate-spin h-8 w-8 border-4 border-primary rounded-full border-t-transparent"})}):l?e.jsxs("div",{className:"space-y-4",children:[e.jsx("div",{className:"p-4 bg-red-500/10 border border-red-500/20 rounded-md text-red-500",children:l}),e.jsx("div",{className:"p-4 bg-amber-500/10 border border-amber-500/20 rounded-md text-sm text-muted-foreground",children:"Select an active widget to generate its install snippet."})]}):e.jsxs(e.Fragment,{children:[e.jsxs("div",{className:"mb-4",children:[e.jsx("h3",{className:"text-sm font-medium mb-2",children:"Instructions:"}),e.jsxs("ol",{className:"list-decimal pl-5 text-sm text-muted-foreground space-y-1",children:[e.jsx("li",{children:"Copy the code below"}),e.jsxs("li",{children:["Paste it just before the closing ",e.jsx("code",{className:"bg-muted px-1 py-0.5 rounded",children:"</body>"})," tag in your HTML"]}),e.jsx("li",{children:"The widget will automatically appear on your website"})]})]}),e.jsxs("div",{className:"relative",children:[e.jsx("pre",{className:"p-4 bg-muted rounded-md overflow-auto max-h-[300px] text-xs",children:e.jsx("code",{children:h})}),e.jsx(r,{size:"sm",variant:"ghost",className:"absolute top-2 right-2",onClick:x,children:g?e.jsx(O,{className:"h-4 w-4 text-green-500"}):e.jsx(le,{className:"h-4 w-4"})})]}),e.jsx("div",{className:"mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-md text-amber-700 text-sm",children:e.jsxs("p",{className:"flex items-start gap-2",children:[e.jsx("span",{className:"mt-0.5",children:"⚠️"}),e.jsxs("span",{children:["Make sure your widget is ",e.jsx("strong",{children:"Active"})," for it to appear on your website. You can change the widget status from the Widgets page."]})]})})]})}),e.jsxs(ae,{className:"flex justify-between",children:[m&&e.jsx(r,{variant:"outline",onClick:m,children:"Close"}),e.jsxs(r,{variant:"link",className:"ml-auto text-primary",onClick:()=>window.open("https://docs.adealo.com/widgets/installation","_blank"),children:[e.jsx(de,{className:"h-4 w-4 mr-1"}),"View Documentation"]})]})]})}function Xe({widgetId:u,widgetName:c,primaryColor:m="#3A36DB",secondaryColor:v="#FFFFFF",position:h="bottom-right",title:y="Book a Demo with Our Team",description:j="Learn how our solution can help your business grow",ctaText:p="Schedule a Meeting",calendlyUrl:l="https://calendly.com/your-calendly-link",onClose:o}){const[g,f]=i.useState(!1),x=`
<!-- Adealo Widget Embed Code -->
<script>
  (function() {
    // Widget configuration
    const widgetConfig = {
      id: "${u||"example-widget-id"}",
      type: "MultiWidget",
      design: {
        position: "${h}",
        primaryColor: "${m}",
        secondaryColor: "${v}",
        theme: "light",
        borderRadius: 8,
        fontFamily: "Inter, system-ui, sans-serif"
      },
      content: {
        title: "${y}",
        description: "${j}",
        ctaText: "${p}",
        welcomeMessage: "👋 Hi there! How can we help you today?",
        quickResponses: ["Book a demo", "Chat with an expert", "Get support"]
      },
      integration: {
        calendlyUrl: "${l}",
        collectLeadData: true,
        requiredFields: ["email", "name"],
        collectVisitorInfo: true
      },
      chatConfig: {
        offlineMessage: "We're currently offline. Leave a message and we'll get back to you soon.",
        inputPlaceholder: "Type your message...",
        teamName: "Support Team",
        responseTime: "Usually responds in a few minutes",
        showAgentNames: true,
        showAgentAvatars: true,
        fileAttachmentsEnabled: true
      }
    };
    
    // Create widget container
    function createWidgetContainer() {
      const container = document.createElement('div');
      container.id = 'adealo-widget-' + widgetConfig.id;
      container.style.position = 'fixed';
      
      // Set position based on configuration
      switch (widgetConfig.design.position) {
        case 'bottom-right':
          container.style.bottom = '20px';
          container.style.right = '20px';
          break;
        case 'bottom-left':
          container.style.bottom = '20px';
          container.style.left = '20px';
          break;
        case 'top-right':
          container.style.top = '20px';
          container.style.right = '20px';
          break;
        case 'top-left':
          container.style.top = '20px';
          container.style.left = '20px';
          break;
        default:
          container.style.bottom = '20px';
          container.style.right = '20px';
      }
      
      container.style.zIndex = '9999';
      document.body.appendChild(container);
      return container;
    }
    
    // Create widget button
    function createWidgetButton(container) {
      const button = document.createElement('button');
      button.id = 'adealo-widget-button-' + widgetConfig.id;
      button.style.width = '60px';
      button.style.height = '60px';
      button.style.borderRadius = '50%';
      button.style.backgroundColor = widgetConfig.design.primaryColor;
      button.style.color = widgetConfig.design.secondaryColor;
      button.style.border = 'none';
      button.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.1)';
      button.style.cursor = 'pointer';
      button.style.display = 'flex';
      button.style.alignItems = 'center';
      button.style.justifyContent = 'center';
      button.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
      
      button.addEventListener('click', function() {
        showWidgetContent(container);
      });
      
      container.appendChild(button);
      return button;
    }
    
    // Create widget content
    function createWidgetContent(container) {
      const content = document.createElement('div');
      content.id = 'adealo-widget-content-' + widgetConfig.id;
      content.style.display = 'none';
      content.style.width = '320px';
      content.style.backgroundColor = '#ffffff';
      content.style.color = '#1a1a1a';
      content.style.borderRadius = widgetConfig.design.borderRadius + 'px';
      content.style.overflow = 'hidden';
      content.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
      content.style.fontFamily = widgetConfig.design.fontFamily;
      
      // Create header
      const header = document.createElement('div');
      header.style.backgroundColor = widgetConfig.design.primaryColor;
      header.style.color = widgetConfig.design.secondaryColor;
      header.style.padding = '16px';
      header.style.position = 'relative';
      
      const title = document.createElement('h3');
      title.style.margin = '0 0 8px 0';
      title.style.fontSize = '18px';
      title.style.fontWeight = '600';
      title.textContent = widgetConfig.content.title;
      
      const description = document.createElement('p');
      description.style.margin = '0';
      description.style.fontSize = '14px';
      description.style.opacity = '0.9';
      description.textContent = widgetConfig.content.description;
      
      const closeButton = document.createElement('button');
      closeButton.style.position = 'absolute';
      closeButton.style.top = '12px';
      closeButton.style.right = '12px';
      closeButton.style.background = 'none';
      closeButton.style.border = 'none';
      closeButton.style.color = 'inherit';
      closeButton.style.cursor = 'pointer';
      closeButton.style.opacity = '0.7';
      closeButton.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      closeButton.addEventListener('click', function() {
        hideWidgetContent(container);
      });
      
      header.appendChild(title);
      header.appendChild(description);
      header.appendChild(closeButton);
      
      // Create body
      const body = document.createElement('div');
      body.style.padding = '16px';
      
      // Create CTA button
      const ctaButton = document.createElement('button');
      ctaButton.style.width = '100%';
      ctaButton.style.padding = '10px 16px';
      ctaButton.style.backgroundColor = widgetConfig.design.primaryColor;
      ctaButton.style.color = widgetConfig.design.secondaryColor;
      ctaButton.style.border = 'none';
      ctaButton.style.borderRadius = '4px';
      ctaButton.style.fontSize = '14px';
      ctaButton.style.fontWeight = '500';
      ctaButton.style.cursor = 'pointer';
      ctaButton.style.display = 'flex';
      ctaButton.style.alignItems = 'center';
      ctaButton.style.justifyContent = 'space-between';
      ctaButton.textContent = widgetConfig.content.ctaText;
      
      const arrowIcon = document.createElement('span');
      arrowIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
      ctaButton.appendChild(arrowIcon);
      
      ctaButton.addEventListener('click', function() {
        window.open(widgetConfig.integration.calendlyUrl, '_blank');
      });
      
      body.appendChild(ctaButton);
      
      // Add powered by
      const poweredBy = document.createElement('div');
      poweredBy.style.textAlign = 'center';
      poweredBy.style.fontSize = '11px';
      poweredBy.style.opacity = '0.5';
      poweredBy.style.marginTop = '12px';
      poweredBy.textContent = 'Powered by Adealo';
      
      body.appendChild(poweredBy);
      
      content.appendChild(header);
      content.appendChild(body);
      container.appendChild(content);
      
      return content;
    }
    
    // Show widget content
    function showWidgetContent(container) {
      const button = document.getElementById('adealo-widget-button-' + widgetConfig.id);
      const content = document.getElementById('adealo-widget-content-' + widgetConfig.id);
      
      button.style.display = 'none';
      content.style.display = 'block';
    }
    
    // Hide widget content
    function hideWidgetContent(container) {
      const button = document.getElementById('adealo-widget-button-' + widgetConfig.id);
      const content = document.getElementById('adealo-widget-content-' + widgetConfig.id);
      
      content.style.display = 'none';
      button.style.display = 'flex';
    }
    
    // Initialize widget
    function initWidget() {
      const container = createWidgetContainer();
      const button = createWidgetButton(container);
      const content = createWidgetContent(container);
    }
    
    // Check if document is already loaded
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      initWidget();
    } else {
      // Otherwise wait for DOMContentLoaded
      document.addEventListener('DOMContentLoaded', initWidget);
    }
  })();
<\/script>
<!-- End Adealo Widget Embed Code -->
    `,C=()=>{navigator.clipboard.writeText(x),f(!0),setTimeout(()=>{f(!1)},2e3)};return e.jsxs(_,{className:"w-full",children:[e.jsxs(Z,{children:[e.jsxs("div",{className:"flex items-center gap-2",children:[e.jsx(R,{className:"h-5 w-5 text-primary"}),e.jsx(ee,{children:"Example Widget Embed Code"})]}),e.jsxs(te,{children:['This is an example embed code for the "',c,'" widget. Use this as a fallback if the Firebase function is not working.']})]}),e.jsxs(se,{children:[e.jsxs("div",{className:"mb-4",children:[e.jsx("h3",{className:"text-sm font-medium mb-2",children:"Instructions:"}),e.jsxs("ol",{className:"list-decimal pl-5 text-sm text-muted-foreground space-y-1",children:[e.jsx("li",{children:"Copy the code below"}),e.jsxs("li",{children:["Paste it just before the closing ",e.jsx("code",{className:"bg-muted px-1 py-0.5 rounded",children:"</body>"})," tag in your HTML"]}),e.jsxs("li",{children:["Update the ",e.jsx("code",{className:"bg-muted px-1 py-0.5 rounded",children:"calendlyUrl"})," with your actual Calendly URL"]}),e.jsx("li",{children:"The widget will automatically appear on your website"})]})]}),e.jsxs("div",{className:"relative",children:[e.jsx("pre",{className:"p-4 bg-muted rounded-md overflow-auto max-h-[300px] text-xs",children:e.jsx("code",{children:x})}),e.jsx(r,{size:"sm",variant:"ghost",className:"absolute top-2 right-2",onClick:C,children:g?e.jsx(O,{className:"h-4 w-4 text-green-500"}):e.jsx(le,{className:"h-4 w-4"})})]}),e.jsx("div",{className:"mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-md text-amber-700 text-sm",children:e.jsxs("p",{className:"flex items-start gap-2",children:[e.jsx("span",{className:"mt-0.5",children:"⚠️"}),e.jsx("span",{children:"This is a simplified example widget. For full functionality, please deploy the Firebase functions."})]})})]}),e.jsxs(ae,{className:"flex justify-between",children:[o&&e.jsx(r,{variant:"outline",onClick:o,children:"Close"}),e.jsxs(r,{variant:"link",className:"ml-auto text-primary",onClick:()=>window.open("https://docs.adealo.com/widgets/installation","_blank"),children:[e.jsx(de,{className:"h-4 w-4 mr-1"}),"View Documentation"]})]})]})}function Ze({widgetId:u,widgetName:c,primaryColor:m="#3A36DB",secondaryColor:v="#FFFFFF",position:h="bottom-right",title:y="Book a Demo with Our Team",description:j="Learn how our solution can help your business grow",ctaText:p="Schedule a Meeting",calendlyUrl:l="https://calendly.com/your-calendly-link",trigger:o,open:g,onOpenChange:f}){const[b,x]=i.useState("script");return e.jsxs(oe,{open:g,onOpenChange:f,children:[o?e.jsx(he,{asChild:!0,children:o}):e.jsx(he,{asChild:!0,children:e.jsxs(r,{variant:"outline",size:"sm",children:[e.jsx(R,{className:"h-4 w-4 mr-2"}),"Get Embed Code"]})}),e.jsxs(re,{className:"sm:max-w-2xl",children:[e.jsxs(we,{children:[e.jsx(ve,{children:"Widget Embed Code"}),e.jsx(ye,{children:"Get the code to embed this widget on your website"})]}),e.jsx("div",{className:"py-4",children:e.jsxs(ie,{value:b,onValueChange:x,children:[e.jsxs(ne,{className:"grid w-full grid-cols-2",children:[e.jsx(T,{value:"script",children:"Hosted Script"}),e.jsx(T,{value:"example",children:"Example Code"})]}),e.jsx(B,{value:"script",className:"mt-4",children:e.jsx(Ke,{widgetId:u,widgetName:c,onError:()=>x("example")})}),e.jsx(B,{value:"example",className:"mt-4",children:e.jsx(Xe,{widgetId:u,widgetName:c,primaryColor:m,secondaryColor:v,position:h,title:y,description:j,ctaText:p,calendlyUrl:l})})]})})]})]})}const et='"Sora", "Space Grotesk", "IBM Plex Sans", "Helvetica Neue", "Segoe UI", sans-serif';function Ot(){const u=Qe(),[c,m]=i.useState([]),[v,h]=i.useState("widgets"),[y,j]=i.useState(!0),[p,l]=i.useState(null),[o,g]=i.useState(null),[f,b]=i.useState(!1),[x,C]=i.useState(null),[q,A]=i.useState(!1),[,V]=i.useState(null),[k,I]=i.useState(null),[w,W]=i.useState(!1),[U,L]=i.useState(!1),[E,F]=i.useState(null);i.useEffect(()=>{(async()=>{try{if(j(!0),l(null),!ue.currentUser){console.error("Authentication error: No user is logged in"),l("You must be logged in to view widgets. Please log in and try again."),m([]);return}console.log("Loading widgets for user:",ue.currentUser.uid);const s=await Pe();console.log(`Successfully loaded ${s.length} widgets`),m(s)}catch(s){console.error("Error loading widgets:",s),s instanceof Error?l(s.message):l("Failed to load widgets. Please try again or create a new widget."),m([])}finally{j(!1)}})()},[]),i.useEffect(()=>{const t=Ge();if(!t)return;let s=!0;return(async()=>{try{const n=await Ae(t);if(!s)return;if(I(n),n?.id){const S=await We(t,n.id);if(!s)return;W(S)}}catch(n){console.error("Failed to load team context:",n)}})(),()=>{s=!1}},[]);const P=c,z=i.useMemo(()=>c.reduce((t,s)=>(t.total+=1,s.status==="active"&&(t.active+=1),s.status==="draft"&&(t.draft+=1),t.views+=s.stats?.views??0,t.interactions+=s.stats?.interactions??0,t.leads+=s.stats?.leads??0,t),{total:0,active:0,draft:0,views:0,interactions:0,leads:0}),[c]),M=i.useMemo(()=>({all:P,active:P.filter(t=>t.status==="active"),inactive:P.filter(t=>t.status==="inactive"),drafts:P.filter(t=>t.status==="draft")}),[P]),ce=i.useMemo(()=>{const t=k?.subscriptionStatus;return t!=="active"&&t!=="trialing"},[k]),G=()=>{u("/create-widget")},je=()=>{(async()=>{if(k?.id)try{const s=await Ye({planType:k?.planType==="assist_automate"?"assist_automate":"team_support",trialStartTrigger:"published",widgetId:E?.id});if(I(a=>a&&{...a,subscriptionStatus:s.status,subscriptionId:s.subscriptionId,trialEnd:s.trialEnd}),L(!1),E?.id){await xe(E.id,"active");const a={...E,status:"active"};m(c.map(n=>n.id===E.id?a:n)),C(a),A(!0)}F(null)}catch(s){console.error("Failed to start trial:",s),l("Unable to start the trial. Please try again.")}})()},Ne=(t,s)=>{const a=fe.routing,n=t.routing??a,S={onRequest:s.handoffPolicy?.onRequest??n.handoffPolicy?.onRequest??a.handoffPolicy?.onRequest??!1,onLowConfidence:s.handoffPolicy?.onLowConfidence??n.handoffPolicy?.onLowConfidence??a.handoffPolicy?.onLowConfidence??!0,onNoAnswer:s.handoffPolicy?.onNoAnswer??n.handoffPolicy?.onNoAnswer??a.handoffPolicy?.onNoAnswer??!0,onSensitiveTopic:s.handoffPolicy?.onSensitiveTopic??n.handoffPolicy?.onSensitiveTopic??a.handoffPolicy?.onSensitiveTopic},d={timezone:s.availability?.timezone??n.availability?.timezone??a.availability?.timezone??"UTC",schedule:s.availability?.schedule?.length?s.availability.schedule:n.availability?.schedule??a.availability?.schedule??[],awayBehavior:s.availability?.awayBehavior??n.availability?.awayBehavior??a.availability?.awayBehavior??"showContactForm"},D={mode:s.offlineBehavior?.mode??n.offlineBehavior?.mode??a.offlineBehavior?.mode??"contactForm",contactFormFields:s.offlineBehavior?.contactFormFields??n.offlineBehavior?.contactFormFields??a.offlineBehavior?.contactFormFields,autoReplyMessage:s.offlineBehavior?.autoReplyMessage??n.offlineBehavior?.autoReplyMessage??a.offlineBehavior?.autoReplyMessage},Be={showAIBadge:s.endUserDisclosure?.showAIBadge??n.endUserDisclosure?.showAIBadge??a.endUserDisclosure?.showAIBadge??!0,aiIntroMessage:s.endUserDisclosure?.aiIntroMessage??n.endUserDisclosure?.aiIntroMessage??a.endUserDisclosure?.aiIntroMessage,expectationsText:s.endUserDisclosure?.expectationsText??n.endUserDisclosure?.expectationsText??a.endUserDisclosure?.expectationsText},J=s.rollout?.testModeAudience??n.rollout?.testModeAudience??a.rollout?.testModeAudience,K=s.rollout?.liveAudience??n.rollout?.liveAudience??a.rollout?.liveAudience;return{...a,...n,...s,handoffPolicy:S,availability:d,offlineBehavior:D,endUserDisclosure:Be,rollout:{...a.rollout??{},...n.rollout??{},...s.rollout??{},testModeAudience:J?{type:J.type,value:J.value}:void 0,liveAudience:K?{type:K.type,segmentId:K.segmentId}:void 0,allowedDomains:s.rollout?.allowedDomains??n.rollout?.allowedDomains??a.rollout?.allowedDomains}}},Y=async(t,s)=>{if(!t.id)return;if(s==="ai_live"&&ce){F(t),L(!0);return}const a=t.routing||fe.routing;if(s!=="human"&&!a?.agentId){l("Select an agent before enabling AI.");return}if(s==="ai_live"){const d=[];if(a?.agentId||d.push("agent"),a?.talkToHumanEnabled||d.push("talk to human"),a?.handoffPolicy?.onRequest||d.push("handoff request"),!a?.handoffPolicy?.onLowConfidence&&!a?.handoffPolicy?.onNoAnswer&&d.push("fallback rules"),a?.endUserDisclosure?.showAIBadge===!1&&d.push("AI badge"),a?.lastAIPreviewAt||d.push("preview"),d.length>0){l(`Complete AI setup before going live: ${d.join(", ")}.`);return}}const S=Ne(t,s==="human"?{firstResponder:"human",aiState:"off",talkToHumanEnabled:!1,handoffPolicy:{onRequest:!1,onLowConfidence:!1,onNoAnswer:!1,onSensitiveTopic:!1}}:{firstResponder:"ai",aiState:s==="ai_test"?"test":"live",talkToHumanEnabled:!0,handoffPolicy:{onRequest:!0,onLowConfidence:!0,onNoAnswer:!0}});await _e(t.id,S),m(d=>d.map(D=>D.id===t.id?{...D,routing:S}:D))},Ce=t=>{t.id&&u(`/create-widget/${t.id}`)},me=t=>{t.id&&u(`/widget/${t.id}/coverage`)},ke=t=>{const s={...t,id:void 0,name:`${t.name} (Copy)`,status:"draft",createdAt:void 0,updatedAt:void 0,stats:{views:0,interactions:0,leads:0}};V(s)},Se=({status:t})=>{switch(t){case"active":return e.jsx(X,{className:"border border-emerald-400/40 bg-emerald-400/10 text-emerald-100",children:"Active"});case"inactive":return e.jsx(X,{variant:"outline",className:"border border-white/15 text-slate-300",children:"Inactive"});case"draft":return e.jsx(X,{variant:"outline",className:"border-amber-400/40 text-amber-200",children:"Draft"});default:return null}},$=({widget:t})=>e.jsxs(_,{className:"group overflow-hidden border border-white/10 bg-white/5 shadow-[0_20px_40px_-32px_rgba(2,6,23,0.9)] backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-white/20 hover:bg-white/10",children:[e.jsx(Z,{className:"pb-3",children:e.jsxs("div",{className:"flex justify-between items-start gap-3",children:[e.jsxs("div",{children:[e.jsx(ee,{className:"text-lg text-white",children:t.name}),e.jsx(te,{className:"text-slate-400",children:t.type})]}),e.jsx(Se,{status:t.status})]})}),e.jsxs(se,{className:"pb-2",children:[e.jsxs("div",{className:"grid grid-cols-3 gap-2 text-sm mb-4",children:[e.jsxs("div",{className:"flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3",children:[e.jsx("span",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Views"}),e.jsx("span",{className:"text-xl font-semibold text-white",children:t.stats?.views||0})]}),e.jsxs("div",{className:"flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3",children:[e.jsx("span",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Interactions"}),e.jsx("span",{className:"text-xl font-semibold text-white",children:t.stats?.interactions||0})]}),e.jsxs("div",{className:"flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-3",children:[e.jsx("span",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Leads"}),e.jsx("span",{className:"text-xl font-semibold text-white",children:t.stats?.leads||0})]})]}),e.jsxs("div",{className:"relative h-32 overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(circle_at_top,_rgba(56,189,248,0.18),_transparent_60%)] flex items-center justify-center mb-2",children:[e.jsx("div",{className:"absolute inset-0 bg-gradient-to-br from-slate-900/60 via-slate-900/30 to-slate-950/80"}),e.jsx("div",{className:"absolute bottom-2 right-2 rounded-lg border border-white/10 bg-white/10 p-2 shadow-[0_10px_30px_-20px_rgba(56,189,248,0.7)] backdrop-blur",children:e.jsx(Oe,{className:"h-5 w-5 text-cyan-200"})}),e.jsxs("div",{className:"relative z-10 text-center max-w-[80%] space-y-1",children:[e.jsx("div",{className:"text-sm font-semibold text-white",children:t.content?.title||"Widget"}),e.jsx("div",{className:"text-xs text-slate-400",children:t.content?.description||"Widget preview"})]})]}),e.jsxs("div",{className:"text-xs text-slate-500",children:["Last updated: ",t.updatedAt?t.updatedAt.toLocaleDateString():"N/A"]})]}),e.jsxs(ae,{className:"flex justify-between pt-2",children:[e.jsxs("div",{className:"flex items-center gap-2",children:[e.jsx(r,{variant:"ghost",size:"sm",onClick:()=>Ce(t),children:"Edit"}),e.jsx(r,{variant:"ghost",size:"sm",onClick:()=>me(t),children:"Coverage"})]}),e.jsxs(Ee,{children:[e.jsx(De,{asChild:!0,children:e.jsxs(r,{variant:"outline",size:"sm",children:[e.jsx(qe,{className:"h-4 w-4 mr-1"}),"Actions"]})}),e.jsxs(Ie,{align:"end",className:"w-48",children:[e.jsx(Le,{children:"Widget Actions"}),e.jsx(N,{onClick:()=>me(t),children:"Routing & Coverage"}),e.jsx(H,{}),e.jsx(N,{onClick:()=>Y(t,"human"),children:"First responder: Human"}),e.jsx(N,{onClick:()=>Y(t,"ai_test"),children:"AI Test"}),e.jsx(N,{onClick:()=>Y(t,"ai_live"),children:"AI Live"}),e.jsx(H,{}),e.jsx(N,{onClick:()=>ke(t),children:"Duplicate"}),e.jsx(H,{}),t.status!=="active"&&e.jsx(N,{onClick:()=>Q(t.id,"active"),children:"Activate"}),t.status!=="inactive"&&e.jsx(N,{onClick:()=>Q(t.id,"inactive"),children:"Deactivate"}),t.status!=="draft"&&e.jsx(N,{onClick:()=>Q(t.id,"draft"),children:"Save as Draft"}),e.jsx(H,{}),t.status==="active"&&e.jsxs(N,{onClick:()=>{g(t),b(!0)},children:[e.jsx(R,{className:"h-4 w-4 mr-2"}),"Get Embed Code"]}),e.jsxs(N,{className:"text-rose-300",onClick:()=>Te(t.id),children:[e.jsx(Ve,{className:"h-4 w-4 mr-2"}),"Delete"]})]})]})]})]}),Te=async t=>{if(confirm("Are you sure you want to delete this widget?"))try{await Me(t),m(c.filter(s=>s.id!==t)),console.log("Widget deleted successfully")}catch(s){console.error("Error deleting widget:",s),l("Failed to delete widget. Please try again.")}},Q=async(t,s)=>{try{if(s==="active"&&ce){const d=c.find(D=>D.id===t)||null;F(d),L(!0),k?.id&&w&&await Fe(k.id,{trialGateTriggeredAt:Re()}),w||l("Ask a workspace admin to start the trial before going live.");return}await xe(t,s);const a=c.find(d=>d.id===t);if(!a)throw new Error(`Widget with ID ${t} not found`);const n={...a,status:s},S=c.map(d=>d.id===t?n:d);m(S),console.log(`Widget ${s==="active"?"activated":s==="inactive"?"deactivated":"saved as draft"}`),s==="active"&&(C(n),A(!0))}catch(a){console.error("Error updating widget status:",a),l("Failed to update widget status. Please try again.")}};return e.jsxs("div",{className:"settings-shell relative min-h-screen bg-background text-foreground",style:{fontFamily:et},children:[e.jsx("div",{className:"pointer-events-none absolute inset-0 bg-transparent"}),e.jsxs("div",{className:"relative z-10 m-2 flex min-h-[calc(100vh-16px)] w-[calc(100%-16px)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_20px_60px_-40px_rgba(2,6,23,0.9)]",children:[o&&e.jsx(Ze,{widgetId:o.id,widgetName:o.name,primaryColor:o.design.primaryColor,secondaryColor:o.design.secondaryColor,position:o.design.position,title:o.content.title,description:o.content.description,ctaText:o.content.ctaText,calendlyUrl:o.integration.calendlyUrl,open:f,onOpenChange:b}),x&&e.jsx(Je,{widget:x,open:q,onOpenChange:t=>{A(t)},onViewWidgets:()=>{A(!1)},onConfigureCoverage:()=>{A(!1),x?.id&&u(`/widget/${x.id}/coverage`)},onSendEmail:t=>{console.log(`Sending embed code to: ${t}`)}}),e.jsx(oe,{open:U,onOpenChange:t=>{L(t),t||F(null)},children:e.jsxs(re,{className:"sm:max-w-3xl",children:[e.jsxs(we,{children:[e.jsx(ve,{children:"Start your trial to go live"}),e.jsx(ye,{children:"Activate your widget for a 14-day trial. Full access to widget + AI during trial."})]}),E&&e.jsxs("div",{className:"rounded-md border border-border/60 bg-muted/30 px-4 py-3 text-sm",children:["You are activating ",e.jsx("span",{className:"font-medium",children:E.name}),"."]}),e.jsx("div",{className:"rounded-md border border-border/60 bg-muted/30 px-4 py-3 text-sm text-muted-foreground",children:"You will choose a plan before your trial ends. No charge today."}),!w&&e.jsx("div",{className:"rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900",children:"Only workspace admins can start the trial. Ask an admin to continue."}),e.jsxs(be,{children:[e.jsx(r,{variant:"outline",onClick:()=>{L(!1),F(null)},children:"Not now"}),e.jsx(r,{onClick:je,disabled:!w,children:"Start trial"})]})]})}),e.jsxs("main",{className:"flex-1 w-full overflow-y-auto",children:[e.jsx("div",{className:"border-b border-white/10 px-6 py-6 lg:px-10",children:e.jsxs("div",{className:"mx-auto flex w-full max-w-[1200px] flex-col gap-6",children:[e.jsxs("div",{className:"flex flex-wrap items-center justify-between gap-4",children:[e.jsxs("div",{className:"space-y-2",children:[e.jsx("p",{className:"text-xs font-semibold uppercase tracking-[0.2em] text-slate-500",children:"Workspace"}),e.jsx("h1",{className:"text-3xl font-semibold text-white",children:"Widgets"}),e.jsx("p",{className:"max-w-xl text-sm text-slate-400",children:"Create, preview, and launch widgets with live AI routing and conversion insights."})]}),e.jsxs("div",{className:"flex items-center gap-3",children:[e.jsx(r,{variant:"outline",onClick:()=>h("drafts"),children:"View drafts"}),e.jsxs(r,{onClick:G,"data-tour":"create-widget",disabled:!w,children:[e.jsx($e,{className:"h-4 w-4 mr-2"}),"Create Widget"]})]})]}),!w&&e.jsx("div",{className:"rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-xs text-amber-200",children:"Only workspace admins can create widgets."}),e.jsxs("div",{className:"grid gap-4 md:grid-cols-2 lg:grid-cols-4",children:[e.jsxs("div",{className:"rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl",children:[e.jsx("p",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Total widgets"}),e.jsx("p",{className:"mt-3 text-2xl font-semibold text-white",children:z.total}),e.jsx("p",{className:"mt-1 text-xs text-slate-500",children:"Across all statuses"})]}),e.jsxs("div",{className:"rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl",children:[e.jsx("p",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Active"}),e.jsx("p",{className:"mt-3 text-2xl font-semibold text-white",children:z.active}),e.jsx("p",{className:"mt-1 text-xs text-slate-500",children:"Live on your site"})]}),e.jsxs("div",{className:"rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl",children:[e.jsx("p",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Leads"}),e.jsx("p",{className:"mt-3 text-2xl font-semibold text-white",children:z.leads}),e.jsx("p",{className:"mt-1 text-xs text-slate-500",children:"Captured in widgets"})]}),e.jsxs("div",{className:"rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl",children:[e.jsx("p",{className:"text-xs uppercase tracking-[0.2em] text-slate-500",children:"Interactions"}),e.jsx("p",{className:"mt-3 text-2xl font-semibold text-white",children:z.interactions}),e.jsx("p",{className:"mt-1 text-xs text-slate-500",children:"Total conversations"})]})]})]})}),e.jsx("div",{className:"px-6 py-6 lg:px-10","data-tour":"widgets-list",children:e.jsxs("div",{className:"mx-auto w-full max-w-[1200px]",children:[p&&e.jsx("div",{className:"mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100",children:p}),e.jsxs(ie,{value:v,onValueChange:h,children:[e.jsxs(ne,{className:"mb-6 rounded-full border border-white/10 bg-white/5 p-1 shadow-[0_16px_40px_-30px_rgba(2,6,23,0.8)] backdrop-blur",children:[e.jsx(T,{value:"widgets",className:"rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white",children:"All Widgets"}),e.jsx(T,{value:"active",className:"rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white",children:"Active"}),e.jsx(T,{value:"inactive",className:"rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white",children:"Inactive"}),e.jsx(T,{value:"drafts",className:"rounded-full px-4 py-2 text-xs font-semibold data-[state=active]:bg-[#151a24] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-slate-400 data-[state=inactive]:hover:bg-[#111623] data-[state=inactive]:hover:text-white",children:"Drafts"})]}),e.jsx(B,{value:"widgets",className:"mt-0",children:y?e.jsx("div",{className:"flex justify-center items-center py-12",children:e.jsx("div",{className:"h-10 w-10 animate-spin rounded-full border-4 border-cyan-400/80 border-t-transparent"})}):M.all.length===0?e.jsxs(_,{className:"w-full p-10 flex flex-col items-center justify-center border border-white/10 bg-white/5 backdrop-blur-xl",children:[e.jsx("div",{className:"rounded-full border border-white/10 bg-white/5 p-4 mb-4",children:e.jsx(He,{className:"h-8 w-8 text-slate-300"})}),e.jsx("h3",{className:"text-xl font-semibold text-white mb-2",children:"No widgets found"}),e.jsx("p",{className:"text-slate-400 text-center max-w-md mb-4",children:"Create your first widget to start collecting leads from your website visitors."}),e.jsxs(r,{onClick:G,disabled:!w,children:[e.jsx(ge,{className:"h-4 w-4 mr-2"}),"Create Widget"]})]}):e.jsxs("div",{className:"grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",children:[M.all.map(t=>e.jsx($,{widget:t},t.id)),e.jsxs(_,{className:`flex flex-col items-center justify-center p-6 border-dashed border-white/15 bg-white/5 text-center transition-all ${w?"cursor-pointer hover:-translate-y-1 hover:border-white/30 hover:bg-white/10":"opacity-60 cursor-not-allowed"}`,onClick:()=>w&&G(),children:[e.jsx("div",{className:"rounded-full border border-white/10 bg-white/5 p-4 mb-4",children:e.jsx(ge,{className:"h-6 w-6 text-slate-300"})}),e.jsx("h3",{className:"font-medium text-white mb-1",children:"Create New Widget"}),e.jsx("p",{className:"text-sm text-slate-400 text-center",children:"Add a new widget to your collection"})]})]})}),e.jsx(B,{value:"active",className:"mt-0",children:e.jsx("div",{className:"grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",children:M.active.map(t=>e.jsx($,{widget:t},t.id))})}),e.jsx(B,{value:"inactive",className:"mt-0",children:e.jsx("div",{className:"grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",children:M.inactive.map(t=>e.jsx($,{widget:t},t.id))})}),e.jsx(B,{value:"drafts",className:"mt-0",children:e.jsx("div",{className:"grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",children:M.drafts.map(t=>e.jsx($,{widget:t},t.id))})})]})]})})]})]})]})}export{Ot as default};
