// Static, isolated sender UI. No credentials, account details, external assets,
// persistent storage, raw upload of unnormalized images, or data interpolation.
function client() {
  const form=document.getElementById('sender'), metadata=document.getElementById('metadata');
  const image=document.getElementById('image'), button=document.getElementById('submit');
  const status=document.getElementById('status');
  const allowed=['version','id','brand','name','model','actions','kind','gym'];
  const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  function invalid(field,message) {
    field.setCustomValidity(message); field.reportValidity();
  }
  for (const field of [metadata,image]) {
    field.addEventListener('input',()=>field.setCustomValidity(''));
  }
  form.addEventListener('submit',async(event)=>{
    event.preventDefault();
    if (button.disabled) return;
    let meta;
    try {
      if (new TextEncoder().encode(metadata.value).length>16*1024) throw Error();
      meta=JSON.parse(metadata.value);
      if (!meta || typeof meta!=='object' || Array.isArray(meta) ||
        Object.keys(meta).some(key=>!allowed.includes(key)) ||
        !idPattern.test(meta.id) || ![1,2].includes(meta.version)) throw Error();
    } catch { invalid(metadata,'请输入有效的器械 JSON（含 UUIDv4、版本；不含 image 字段）'); return; }
    const file=image.files[0];
    if (!file || file.size===0 || file.size>384*1024) {
      invalid(image,'请选择经过本地规范化、大小不超过 384 KiB 的 PNG'); return;
    }
    // Snapshot inputs before async reads, then freeze controls until receipt.
    button.disabled=true; metadata.readOnly=true; image.disabled=true;
    status.textContent='正在投送…';
    try {
      const bytes=new Uint8Array(await file.arrayBuffer());
      if (![137,80,78,71,13,10,26,10].every((v,i)=>v===bytes[i])) throw Error('选择的文件不是 PNG');
      let binary='';
      for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      const candidate={...meta,image:{mime:'image/png',base64:btoa(binary)}};
      const response=await fetch('/sender',{
        method:'POST',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(30000),
        headers:{'Content-Type':'application/json','X-Repfolio-Sender':'1',...(meta.version===2?{'X-Repfolio-Candidate-Version':'2'}:{})},
        body:JSON.stringify(candidate),
      });
      if (![200,201].includes(response.status)) {
        const errors={400:'候选资料或图片格式无效',401:'登录已失效，请重新打开页面认证',403:'未获授权，请重新打开页面认证',
          409:'相同 UUID 已用于不同内容，请勿自动换号重试',413:'资料或图片超过大小限制',415:'请求格式无效',429:'投送频率或收件箱容量已达上限'};
        throw Error(errors[response.status] || '投送未确认（HTTP '+response.status+'）');
      }
      const receipt=await response.json();
      if (receipt.id!==meta.id || !Number.isSafeInteger(receipt.expiresAt) || typeof receipt.acknowledged!=='boolean') {
        throw Error('未能核验回执');
      }
      status.textContent='投送成功'+(receipt.acknowledged?'（已确认导入）':'（待手机确认）')+'\n'+JSON.stringify(receipt);
      // Intentionally retain original input for an exact idempotent retry.
    } catch(error) {
      status.textContent=(error instanceof Error?error.message:'投送未确认')+'；如需重试，请保留原 UUID 和原图片';
    } finally {
      button.disabled=false; metadata.readOnly=false; image.disabled=false;
    }
  });
}
const css=`
*{box-sizing:border-box}html{color-scheme:light}body{margin:0;padding:2rem 1rem;font:1rem/1.5 system-ui,sans-serif;background:#f4f6fa;color:#17243a}
main{max-width:42rem;margin:auto;background:white;padding:clamp(1rem,4vw,2rem);border:1px solid #c9d2df;border-radius:1rem}
h1{font-size:1.6rem;margin:0 0 .75rem}label{display:block;font-weight:650;margin-top:1.5rem}p{margin:.25rem 0 .75rem}
textarea,input,button{font:inherit;font-size:max(1rem,1em);min-block-size:48px;max-inline-size:100%;margin-block:.25rem;padding:.6rem;border:1px solid #72829a;border-radius:.5rem}
textarea{display:block;width:100%;font-family:ui-monospace,monospace;resize:vertical}
button{width:100%;margin-top:1rem;background:#2451d4;color:white;border:none;font-weight:650;cursor:pointer}
button:disabled{opacity:.6;cursor:default}:focus-visible{outline:3px solid #2451d4;outline-offset:3px}
#status{white-space:pre-wrap;overflow-wrap:anywhere;margin:1rem 0 0}
`;
export function senderPage(headers) {
  const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  headers.set('Content-Type','text/html; charset=utf-8');
  headers.set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`);
  headers.set('X-Frame-Options','DENY');
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>私人器械投送 | Repfolio</title><style nonce="${nonce}">${css}</style></head>
<body><main><h1>Repfolio · 私人器械投送</h1><p>仅投送候选器械，不读取收件箱或训练记录。请在手机内确认导入。</p>
<form id="sender" method="post" action="/sender">
<label for="metadata">器械资料 JSON（必填）</label><p id="metadata-help">粘贴现有投送用 JSON，确保 UUIDv4 唯一，含 version、brand、name、model 等；无需 image 字段。</p>
<textarea name="metadata" id="metadata" rows="9" maxlength="16384" spellcheck="false" autocapitalize="none" required aria-describedby="metadata-help"></textarea>
<label for="image">已规范化的 PNG（必填）</label><p id="image-help">使用原有本地图片规范化工具处理，最长边 768 px、最大 384 KiB；不上传原始照片。</p>
<input name="image" id="image" type="file" accept="image/png,.png" required aria-describedby="image-help">
<button type="submit" id="submit">投送到器械收件箱</button>
<p id="status" role="status" aria-live="polite"></p></form>
<noscript><p>此页面需要 JavaScript 以发送经验证的 JSON。禁用 JavaScript 时无法投送。</p></noscript>
</main><script nonce="${nonce}">(${client.toString()})();</script></body></html>`,{headers});
}
