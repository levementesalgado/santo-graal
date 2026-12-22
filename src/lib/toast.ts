// Toast mínimo sem dependência: um aviso temporário no canto da tela.
function show(message: string) {
  const el = document.createElement('div')
  el.textContent = message
  el.setAttribute('role', 'status')
  el.style.cssText = 'position:fixed;right:16px;top:16px;z-index:9999;background:#14532d;color:#fff;padding:10px 14px;border-radius:10px;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.25)'
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 3000)
}
export const toast = { success: show, info: show, error: show }
