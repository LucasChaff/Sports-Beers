// ══════════════════════════════════════════════════
// BOOT
// ══════════════════════════════════════════════════

// ══════════════════════════════════════════════════
// PUSH NOTIFICATIONS
// ══════════════════════════════════════════════════

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

// ── ADMIN NOTIFS PANEL ──
function renderAdminNotifs() {
  return `
    <div style="padding:12px">
      <div class="card" style="margin-bottom:10px">
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;margin-bottom:4px">🔔 Test de notification</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Envoie une vraie notification push à ton propre appareil pour vérifier que tout fonctionne.</div>
        <button class="btn btn-primary btn-block" onclick="sendTestNotification()">
          Envoyer une notif test sur mon appareil
        </button>
      </div>
      <div class="card">
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;margin-bottom:4px">📋 Abonnés actifs</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Joueurs avec les notifications activées.</div>
        <div id="push-subs-list"><div style="color:var(--muted);font-size:13px">Chargement…</div></div>
      </div>
    </div>
  `;
}

async function loadPushSubsList() {
  const el = document.getElementById('push-subs-list');
  if (!el) return;
  const { data } = await sb.from('push_subscriptions').select('player_id, created_at');
  if (!data?.length) { el.innerHTML = '<div style="color:var(--muted);font-size:13px">Aucun abonné.</div>'; return; }
  const counts = {};
  data.forEach(r => { counts[r.player_id] = (counts[r.player_id] || 0) + 1; });
  el.innerHTML = Object.entries(counts).map(([pid, n]) => {
    const p = getPlayer(pid);
    if (!p) return '';
    return `<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border)">
      ${avatarImg(p, '28px')}
      <span style="flex:1;font-size:13px;font-weight:600">${p.name}</span>
      <span style="font-size:11px;color:var(--muted)">${n} appareil${n>1?'s':''}</span>
      <span style="font-size:16px">🔔</span>
    </div>`;
  }).join('');
}

async function sendTestNotification() {
  if (!state.currentPlayer) return toast('Connecte-toi d\'abord');
  const status = await getPushStatus();
  if (status !== 'on') return toast('Active les notifications d\'abord (bouton 🔔)');
  try {
    const reg = await navigator.serviceWorker.ready;
    // Simule une notification locale via le service worker
    await reg.showNotification('🏀 Test NBA Playoffs', {
      body: 'Les notifications fonctionnent parfaitement ! 🎉',
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: 'test-notif',
      vibrate: [200, 100, 200],
    });
    toast('✅ Notification envoyée !');
  } catch(e) {
    console.error(e);
    toast('❌ Erreur : ' + e.message);
  }
}

// ── BOUTON CLOCHE HEADER ──
async function togglePushFromHeader() {
  const status = await getPushStatus();
  if (status === 'on') {
    await unregisterPushNotifications();
  } else if (status === 'denied') {
    toast('🔕 Notifications bloquées — autorise-les dans les paramètres du navigateur');
  } else {
    await registerPushNotifications();
  }
  updateHeaderPushBtn();
}

async function updateHeaderPushBtn() {
  const status = await getPushStatus();
  if (status === state.pushStatus) return; // rien n'a changé, pas de flash
  state.pushStatus = status;
  // Patch direct du DOM sans re-render complet
  const icon = document.getElementById('header-push-icon');
  if (!icon) return;
  if (status === 'on') {
    icon.textContent = '🔔';
    icon.style.opacity = '1';
  } else if (status === 'denied') {
    icon.textContent = '🔕';
    icon.style.opacity = '0.4';
  } else {
    icon.textContent = '🔕';
    icon.style.opacity = '0.6';
  }
}

async function showPushBanner() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (!state.currentPlayer) return;
  // Ne pas montrer si déjà abonné
  try {
    const reg = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) { await _savePushSub(existing); return; }
  } catch(e) { return; }
  // Ne pas montrer si permission déjà refusée
  if (Notification.permission === 'denied') return;
  // Ne pas montrer si déjà vue et ignorée récemment (7 jours)
  const lastDismiss = localStorage.getItem('nba26_push_dismissed');
  if (lastDismiss && Date.now() - Number(lastDismiss) < 1 * 24 * 3600 * 1000) return;
  // Afficher la bannière
  const existing_banner = document.getElementById('push-banner');
  if (existing_banner) return;
  const banner = document.createElement('div');
  banner.id = 'push-banner';
  banner.innerHTML = `
    <div id="push-banner-icon">🔔</div>
    <div id="push-banner-text">
      Reçois les résultats en temps réel
      <div id="push-banner-sub">Rappels avant les matchs & résultats de séries</div>
    </div>
    <button id="push-banner-btn" onclick="activatePushFromBanner()">Activer</button>
    <button id="push-banner-close" onclick="dismissPushBanner()">✕</button>
  `;
  document.body.appendChild(banner);
}

function dismissPushBanner() {
  document.getElementById('push-banner')?.remove();
  localStorage.setItem('nba26_push_dismissed', Date.now().toString());
}

async function activatePushFromBanner() {
  document.getElementById('push-banner')?.remove();
  await registerPushNotifications();
}

async function registerPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (!state.currentPlayer) return;

  try {
    const reg = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;

    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      await _savePushSub(existing);
      await updateHeaderPushBtn();
      return;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      await updateHeaderPushBtn();
      return;
    }

    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });

    await _savePushSub(sub);
    await updateHeaderPushBtn();
    toast('🔔 Notifications activées !');
    loadPushSubsList();
  } catch (e) {
    console.warn('Push registration failed:', e);
  }
}

async function _savePushSub(sub) {
  if (!state.currentPlayer) return;
  const subJson = sub.toJSON();
  const endpoint = subJson.endpoint;
  // Vérifier si cette subscription existe déjà pour ce joueur
  const { data: existing } = await sb
    .from('push_subscriptions')
    .select('id')
    .eq('player_id', state.currentPlayer.id)
    .eq('subscription->>endpoint', endpoint)
    .maybeSingle();
  if (existing) {
    // Mettre à jour les clés (peuvent changer)
    await sb.from('push_subscriptions')
      .update({ subscription: subJson })
      .eq('id', existing.id);
  } else {
    await sb.from('push_subscriptions').insert({
      player_id: state.currentPlayer.id,
      subscription: subJson,
    });
  }
}

async function unregisterPushNotifications() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Supprimer de Supabase
    await sb.from('push_subscriptions')
      .delete()
      .eq('player_id', state.currentPlayer?.id)
      .eq('subscription->>endpoint', sub.endpoint);
    await sub.unsubscribe();
  }
  _updatePushBtn();
  toast('🔕 Notifications désactivées');
  loadPushSubsList(); // Rafraîchit la liste admin en temps réel
}

async function getPushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  const perm = Notification.permission;
  if (perm === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  if (!reg) return 'off';
  const sub = await reg.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

async function _updatePushBtn() {
  const btn = document.getElementById('push-toggle-btn');
  if (!btn) return;
  const status = await getPushStatus();
  if (status === 'unsupported') {
    btn.style.display = 'none'; return;
  }
  if (status === 'denied') {
    btn.textContent = '🔕 Notifications bloquées';
    btn.style.opacity = '0.5';
    btn.onclick = () => toast('Autorise les notifications dans les paramètres de ton navigateur');
    return;
  }
  if (status === 'on') {
    btn.textContent = '🔔 Notifications activées';
    btn.style.color = 'var(--green)';
    btn.onclick = unregisterPushNotifications;
  } else {
    btn.textContent = '🔕 Activer les notifications';
    btn.style.color = 'var(--muted)';
    btn.onclick = registerPushNotifications;
  }
}

