import{a as F,b as j}from"./chunk-V24NHMRU.js";import{a as z}from"./chunk-T7G2FAPY.js";import{g as P}from"./chunk-4OL4MY6L.js";import{a as I}from"./chunk-WY5ZFR65.js";import{M as O}from"./chunk-5LMKRMJC.js";import"./chunk-VKHTAFNW.js";import"./chunk-FKS5GGIH.js";import"./chunk-ACSXAA4V.js";import{b as d}from"./chunk-SMF3CERZ.js";import{A as x,B as E}from"./chunk-AWMLWF6Z.js";import"./chunk-XKFBNLWC.js";import"./chunk-HMV4UKIV.js";import"./chunk-OVUCYN5R.js";import"./chunk-G7XSF4ZL.js";import"./chunk-ZAPCRERP.js";import"./chunk-CYJ7SAQH.js";import"./chunk-ZY27NR5G.js";import{H as L,K as A,M as f,Za as N,sb as U,ub as M}from"./chunk-ZNZL5CAB.js";import{a as K,b as Q}from"./chunk-2QO4C2SD.js";import"./chunk-LN2PZSLC.js";import{b as v}from"./chunk-BGWDQBLP.js";import"./chunk-ZBEXC4CL.js";import"./chunk-JSMDZQYE.js";import"./chunk-J4J7EU5G.js";import"./chunk-LY2CMTSK.js";import"./chunk-527JR6KB.js";import{S as D,y as R}from"./chunk-4FLP5ZZP.js";import"./chunk-N7ETGQHA.js";import{e as _}from"./chunk-I6GYB6JE.js";var t=_(Q(),1);var a=_(K(),1);var B=d.img`
  && {
    height: ${e=>e.size==="sm"?"65px":"140px"};
    width: ${e=>e.size==="sm"?"65px":"140px"};
    border-radius: 16px;
    margin-bottom: 12px;
  }
`,X=e=>{if(!R(e))return e;try{let i=D(e);return i.includes("\uFFFD")?e:i}catch{return e}},Y=e=>{try{let i=v.decode(e),o=new TextDecoder().decode(i);return o.includes("\uFFFD")?e:o}catch{return e}},Z=e=>{let{types:i,primaryType:o,...l}=e.typedData;return(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)(ie,{data:l}),(0,t.jsx)(z,{text:(s=e.typedData,JSON.stringify(s,null,2)),itemName:"full payload to clipboard"})," "]});var s},ee=({method:e,messageData:i,copy:o,iconUrl:l,isLoading:s,success:p,walletProxyIsLoading:g,errorMessage:u,isCancellable:h,onSign:c,onCancel:C,onClose:m})=>(0,t.jsx)(I,{title:o.title,subtitle:o.description,showClose:!0,onClose:m,icon:O,iconVariant:"subtle",helpText:u?(0,t.jsx)(re,{children:u}):void 0,primaryCta:{label:o.buttonText,onClick:c,disabled:s||p||g,loading:s},secondaryCta:h?{label:"Not now",onClick:C,disabled:s||p||g}:void 0,watermark:!0,children:(0,t.jsxs)(P,{children:[l?(0,t.jsx)(B,{style:{alignSelf:"center"},size:"sm",src:l,alt:"app image"}):null,(0,t.jsxs)(te,{children:[e==="personal_sign"&&(0,t.jsx)(k,{children:X(i)}),e==="eth_signTypedData_v4"&&(0,t.jsx)(Z,{typedData:i}),e==="solana_signMessage"&&(0,t.jsx)(k,{children:Y(i)})]})]})}),Ee={component:()=>{let{authenticated:e}=M(),{initializeWalletProxy:i,closePrivyModal:o}=N(),{navigate:l,data:s,onUserCloseViaDialogOrKeybindRef:p}=U(),[g,u]=(0,a.useState)(!0),[h,c]=(0,a.useState)(""),[C,m]=(0,a.useState)(),[S,w]=(0,a.useState)(null),[q,b]=(0,a.useState)(!1);(0,a.useEffect)((()=>{e||l("LandingScreen")}),[e]),(0,a.useEffect)((()=>{i(3e4).then((r=>{u(!1),r||(c("An error has occurred, please try again."),m(new E(new x(h,f.E32603_DEFAULT_INTERNAL_ERROR.eipCode))))}))}),[]);let{method:V,data:J,confirmAndSign:W,onSuccess:$,onFailure:G,uiOptions:n}=s.signMessage,H={title:n?.title||"Sign message",description:n?.description||"Signing this message will not cost you any fees.",buttonText:n?.buttonText||"Sign and continue"},y=r=>{r?$(r):G(C||new E(new x("The user rejected the request.",f.E4001_USER_REJECTED_REQUEST.eipCode))),o({shouldCallAuthOnSuccess:!1}),setTimeout((()=>{w(null),c(""),m(void 0)}),200)};return p.current=()=>{y(S)},(0,t.jsx)(ee,{method:V,messageData:J,copy:H,iconUrl:n?.iconUrl&&typeof n.iconUrl=="string"?n.iconUrl:void 0,isLoading:q,success:S!==null,walletProxyIsLoading:g,errorMessage:h,isCancellable:n?.isCancellable,onSign:async()=>{b(!0),c("");try{let r=await W();w(r),b(!1),setTimeout((()=>{y(r)}),1400)}catch(r){console.error(r);let T=r instanceof A&&r.code===L.MISSING_MFA_ENROLLMENT?r.message:"An error has occurred, please try again.";c(T),m(new E(new x(T,f.E32603_DEFAULT_INTERNAL_ERROR.eipCode))),b(!1)}},onCancel:()=>y(null),onClose:()=>y(S)})}},te=d.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
`,re=d.p`
  && {
    margin: 0;
    width: 100%;
    text-align: center;
    color: var(--privy-color-error-dark);
    font-size: 14px;
    line-height: 22px;
  }
`,ie=d(j)`
  margin-top: 0;
`,k=d(F)`
  margin-top: 0;
`;export{Ee as SignRequestScreen,ee as SignRequestView,Ee as default};
