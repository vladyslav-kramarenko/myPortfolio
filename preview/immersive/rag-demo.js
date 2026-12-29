// A transparent, deterministic retrieval illustration, independent of the Python project.
const documents = [
  {title:'Account guide § 2', keywords:'password reset account access', text:'Open Settings → Account, select Reset password, and follow the email link.'},
  {title:'Billing guide § 1', keywords:'invoice copy billing receipt', text:'Open Billing → Invoices, choose the month, and download the PDF.'}
];
const tokens = text => new Set(text.toLowerCase().match(/[a-z]+/g) || []);
function search(query) {
  const words = tokens(query);
  return documents.map(doc => ({doc, score:[...tokens(doc.keywords)].filter(word=>words.has(word)).length}))
    .filter(result=>result.score>0).sort((a,b)=>b.score-a.score)[0]?.doc;
}
function activate(root) {
  for (const demo of root.querySelectorAll('[data-rag-demo][hidden]')) demo.hidden=false;
}
document.addEventListener('click', event=>{
  const button=event.target.closest('button[data-question]');
  const demo=button?.closest('[data-rag-demo]');
  if (!demo) return;
  const result=search(button.dataset.question);
  for(const item of demo.querySelectorAll('button[data-question]')) item.setAttribute('aria-pressed',String(item===button));
  demo.querySelector('[data-rag-source]').textContent=result?'Source: '+result.title:'No matching source';
  demo.querySelector('[data-rag-answer]').textContent=result?result.text:'No answer in the sample documents. Ask a different question.';
});
activate(document);
new MutationObserver(()=>activate(document)).observe(document.body,{childList:true,subtree:true});
