(() => {
  let deferredPrompt = null;
  let installedThisPage = false;
  const modes = ['standalone','minimal-ui','fullscreen','window-controls-overlay'];
  const queries = modes.map(mode => window.matchMedia('(display-mode: '+mode+')'));
  const buttons = () => [...document.querySelectorAll('[data-install-app]')];
  const appMode = () => queries.some(q => q.matches) || window.navigator.standalone === true ||
    document.referrer.startsWith('android-app://');
  const isIOS = () => (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !window.MSStream;
  function syncButtons(){
    const hidden = appMode() || installedThisPage;
    buttons().forEach(btn => {
      btn.hidden = hidden;
      btn.style.display = hidden ? 'none' : '';
    });
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    if(!appMode() && !installedThisPage) deferredPrompt = event;
    syncButtons();
  });
  window.addEventListener('appinstalled', () => {
    installedThisPage = true;
    deferredPrompt = null;
    syncButtons();
  });
  async function installApp(){
    if(appMode() || installedThisPage){syncButtons();return;}
    if(deferredPrompt){
      const prompt = deferredPrompt;
      deferredPrompt = null;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if(choice?.outcome === 'accepted') installedThisPage = true;
      } catch(_) {}
      syncButtons();
      return;
    }
    if(isIOS()){
      alert('Se ainda não adicionou o app, use Compartilhar e Adicionar à Tela de Início no navegador. Se já instalou, abra pelo ícone FR Motors.');
      return;
    }
    alert('Se o FR Motors já está instalado, abra pelo ícone do aplicativo. Caso contrário, verifique a opção Instalar app no menu do navegador. Não é necessário reinstalar o navegador.');
  }
  function init(){
    buttons().forEach(btn => btn.addEventListener('click', installApp));
    syncButtons();
  }
  queries.forEach(q => {
    if(q.addEventListener) q.addEventListener('change',syncButtons);
    else if(q.addListener) q.addListener(syncButtons);
  });
  window.addEventListener('pageshow',syncButtons);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();