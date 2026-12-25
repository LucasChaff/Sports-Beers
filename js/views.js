// ══════════════════════════════════════════════════
// RENDER ENGINE
// ══════════════════════════════════════════════════
function render() {
  const root = document.getElementById('root');

  if (state.loading) {
    root.innerHTML = `<div class="load-screen"><div class="spinner"></div><div class="load-label">Chargement</div></div>`;
    return;
  }

  if (state.showOnboarding) {
    root.innerHTML = `
      ${renderOnboarding()}
      <div id="toast"></div>
    `;
    return;
  }

  const cp = state.currentPlayer;

  let pageContent = '';
  if (state.currentPage === 'leaderboard') pageContent = renderLeaderboard();
  else if (state.currentPage === 'predictions') pageContent = renderPredictions();
  else if (state.currentPage === 'mypicks') pageContent = renderMyPicks();
  else if (state.currentPage === 'bracket') pageContent = renderBracket();
  else if (state.currentPage === 'series') pageContent = renderSeriesPage();
  else if (state.currentPage === 'admin') pageContent = renderAdmin();

  root.innerHTML = `
    <div id="app">
      <div class="app-header">
        <div class="header-top">
          <div class="logo-mark">🏀</div>
          <div>
            <div class="header-wordmark">NBA <span>Playoffs</span></div>
            <div class="header-season">Saison 2026 · Pronostics</div>
          </div>
          <button class="header-player-btn" onclick="openRules()" style="padding:6px 10px;margin-left:0" title="Règles du jeu">
            <span style="font-size:14px">📖</span>
          </button>
          <button class="header-player-btn" id="header-theme-btn" onclick="toggleTheme()" style="padding:6px 10px;margin-left:0" title="Thème clair / sombre">
            <span style="font-size:14px" id="header-theme-icon">${document.documentElement.dataset.theme==='light'?'☀️':'🌙'}</span>
          </button>
          <button class="header-player-btn" id="header-push-btn" onclick="togglePushFromHeader()" style="padding:6px 10px;margin-left:0" title="Notifications">
            <span style="font-size:14px;opacity:${state.pushStatus === 'denied' ? '0.4' : state.pushStatus === 'on' ? '1' : '0.6'}" id="header-push-icon">${state.pushStatus === 'on' ? '🔔' : '🔕'}</span>
          </button>
          <button class="header-player-btn" onclick="switchPlayer()">
            ${cp?.avatar_url
              ? `<img src="${cp.avatar_url}" style="width:20px;height:20px;border-radius:50%;object-fit:cover;flex-shrink:0" onerror="this.style.display='none'">`
              : `<span class="player-dot" style="background:${cp?.avatar_color || '#555'}">${initials(cp?.name || '?')}</span>`}
            ${cp?.name || '—'}
          </button>
        </div>

        <div class="nav-bar">
          <button class="nav-item ${state.currentPage==='leaderboard'?'active':''}" onclick="navTo('leaderboard')">
            <span class="nav-icon">🏆</span>Classement
          </button>
          <button class="nav-item ${state.currentPage==='mypicks'?'active':''}" onclick="navTo('mypicks')">
            <span class="nav-icon">🧠</span>Mes picks
          </button>
          <button class="nav-item ${state.currentPage==='predictions'?'active':''}" onclick="navTo('predictions')">
            <span class="nav-icon">📋</span>Pronostics
          </button>
          <button class="nav-item ${state.currentPage==='bracket'?'active':''}" onclick="navTo('bracket')">
            <span class="nav-icon">🗂</span>Bracket
          </button>
          <button class="nav-item ${state.currentPage==='series'?'active':''}" onclick="navTo('series')">
            <span class="nav-icon">📊</span>Séries
          </button>
          <button class="nav-item ${state.currentPage==='admin'?'active':''}" onclick="navTo('admin')">
            <span class="nav-icon">⚙️</span>Admin
          </button>
        </div>
      </div>

      <div class="page active">${pageContent}</div>
      </div>

      <div id="toast"></div>
        `;
    }     

function navTo(p){state.currentPage=p;render();if(p==='admin')setTimeout(_renderAdminSyncStatus,0);}

function toggleTheme() {
  const isLight = document.documentElement.dataset.theme === 'light';
  const next = isLight ? 'dark' : 'light';
  document.documentElement.dataset.theme = next === 'dark' ? '' : 'light';
  localStorage.setItem('nba26_theme', next);
  const icon = document.getElementById('header-theme-icon');
  if (icon) icon.textContent = next === 'light' ? '☀️' : '🌙';
}

// Init theme on load
(function(){
  const saved = localStorage.getItem('nba26_theme');
  if (saved === 'light') document.documentElement.dataset.theme = 'light';
})();

function switchPlayer() {
  if(!confirm('Changer de joueur ?')) return;
  state.currentPlayer=null; localStorage.removeItem('nba26_player');
  state.showOnboarding=true; state.onboardLogin=state.players.length>0;
  state.selectedLoginPlayer=null; render();
}

// ── ONBOARDING ──
function renderOnboarding() {
  const hasP=state.players.length>0;
  const isLogin=state.onboardLogin&&hasP;
  return `<div class="onboard-screen">
    <div class="onboard-box">
      <div class="onboard-hero">
        <span class="onboard-ball">🏀</span>
        <div class="onboard-title">NBA <em>Playoffs</em><br>2026</div>
        <div class="onboard-sub">Fais tes pronostics, gagne des points, écrase ta famille.</div>
        <button class="btn btn-ghost btn-sm" onclick="openRules()" style="margin-top:10px;font-size:12px;color:var(--muted)">
          📖 Lire les règles du jeu
        </button>
      </div>
      ${hasP?`<div class="tab-pills">
        <button class="tab-pill ${!isLogin?'active':''}" onclick="state.onboardLogin=false;render()">Nouveau joueur</button>
        <button class="tab-pill ${isLogin?'active':''}" onclick="state.onboardLogin=true;render()">Me connecter</button>
      </div>`:''}
      ${!isLogin?`
        <div style="margin-bottom:12px"><label>Ton prénom</label><input id="ob-name" placeholder="Ex: Marie" maxlength="20" style="margin-top:5px" oninput="updateObAvatar()" onkeydown="if(event.key==='Enter')document.getElementById('ob-pin').focus()"></div>
        <div class="avatar-upload-wrap" style="margin-bottom:14px">
          <div class="avatar-upload-preview" id="ob-avatar-preview" onclick="triggerObAvatarUpload()" title="Ajouter une photo">
            <span id="ob-avatar-initials" style="font-family:'Barlow Condensed',sans-serif;font-size:26px;font-weight:800;color:var(--muted)">?</span>
          </div>
          <span class="avatar-upload-label">Photo de profil <span style="color:var(--dim)">(optionnel)</span></span>
          <span id="ob-avatar-status" style="font-size:11px;color:var(--green);display:none">✓ Photo sélectionnée</span>
        </div>
        <div style="margin-bottom:10px"><label>PIN secret — 4 chiffres</label><input id="ob-pin" class="pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="••••" style="margin-top:5px"></div>
        <div style="margin-bottom:20px"><label>Confirme le PIN</label><input id="ob-pin2" class="pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="••••" style="margin-top:5px" onkeydown="if(event.key==='Enter')onboardCreate()"></div>
        <button class="btn btn-primary btn-block" onclick="onboardCreate()">Créer mon profil →</button>
      `:`
        ${state.players.length > 6 ? `
        <div style="position:relative;margin-bottom:10px">
          <span style="position:absolute;left:11px;top:50%;transform:translateY(-50%);font-size:14px;pointer-events:none">🔍</span>
          <input id="ob-search" placeholder="Recherche ton prénom…" autocomplete="off"
            style="padding-left:34px;margin-top:0"
            oninput="filterLoginPlayers(this.value)">
        </div>` : ''}
        <div class="player-grid" id="ob-player-grid" style="max-height:260px;overflow-y:auto;margin-bottom:4px">
          ${state.players.slice().sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(p=>`
            <button class="player-select-btn ${state.selectedLoginPlayer===p.id?'selected':''}"
              data-name="${p.name.toLowerCase()}"
              onclick="selectLoginPlayer('${p.id}')">
              ${avatarImg(p, '32px', 'flex-shrink:0')}
              ${p.name}
            </button>`).join('')}
        </div>
        <div id="ob-no-result" style="display:none;text-align:center;font-size:13px;color:var(--muted);padding:10px 0">Aucun joueur trouvé</div>
        <div style="margin-bottom:20px;margin-top:12px"><label>Ton PIN</label><input id="ob-login-pin" class="pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="••••" style="margin-top:5px" onkeydown="if(event.key==='Enter')doLogin()"></div>
        <button class="btn btn-primary btn-block" onclick="doLogin()">Connexion →</button>
      `}
    </div>
  </div>`;
}

function filterLoginPlayers(query) {
  const q = query.toLowerCase().trim();
  const btns = document.querySelectorAll('#ob-player-grid .player-select-btn');
  let visible = 0;
  btns.forEach(btn => {
    const name = btn.dataset.name || '';
    const show = !q || name.includes(q);
    btn.style.display = show ? '' : 'none';
    if (show) visible++;
  });
  const noResult = document.getElementById('ob-no-result');
  if (noResult) noResult.style.display = visible === 0 ? 'block' : 'none';
}

function selectLoginPlayer(id) {
  state.selectedLoginPlayer = id;
  document.querySelectorAll('#ob-player-grid .player-select-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.getAttribute('onclick').includes(`'${id}'`));
  });
  // Focus PIN
  setTimeout(() => document.getElementById('ob-login-pin')?.focus(), 50);
}

// Fichier photo sélectionné pendant l'onboarding (avant création du compte)
let _obAvatarFile = null;

function updateObAvatar() {
  const name = document.getElementById('ob-name')?.value.trim() || '';
  const prev = document.getElementById('ob-avatar-preview');
  const ini = document.getElementById('ob-avatar-initials');
  if (!prev || !ini) return;
  if (_obAvatarFile) return; // photo déjà sélectionnée, ne pas écraser
  const color = name ? avatarColor(name) : '#555';
  ini.textContent = name ? initials(name) : '?';
  ini.style.color = color;
  prev.style.borderColor = name ? color : 'var(--border2)';
}

function triggerObAvatarUpload() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('❌ Image trop lourde (max 3 Mo)');
    _obAvatarFile = file;
    // Prévisualisation locale
    const reader = new FileReader();
    reader.onload = e => {
      const prev = document.getElementById('ob-avatar-preview');
      if (prev) prev.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
      const status = document.getElementById('ob-avatar-status');
      if (status) status.style.display = 'inline';
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

async function onboardCreate() {
  const name=document.getElementById('ob-name')?.value.trim();
  const pin=document.getElementById('ob-pin')?.value;
  const pin2=document.getElementById('ob-pin2')?.value;
  if(!name) return toast('Entre un prénom !');
  if(!/^\d{4}$/.test(pin)) return toast('Le PIN doit être 4 chiffres exactement.');
  if(pin!==pin2) return toast('Les PINs ne correspondent pas !');
  if(state.players.find(p=>p.name.toLowerCase()===name.toLowerCase())) return toast('❌ Ce prénom est déjà pris !');

  const player = await createPlayer(name, pin);
  if (!player) return;

  // Upload la photo si une a été sélectionnée
  if (_obAvatarFile) {
    const url = await uploadAvatar(_obAvatarFile, player.id);
    if (url) {
      await saveAvatarUrl(player.id, url);
      player.avatar_url = url;
    }
    _obAvatarFile = null;
  }

  await loadPlayers();
  computeLeaderboard();
  setCurrentPlayer(state.players.find(p => p.id === player.id) || player);
}
async function doLogin() {
  const pid = state.selectedLoginPlayer;
  const pin = document.getElementById('ob-login-pin')?.value;

  if (!pid) return toast('Sélectionne ton profil !');

  const player = state.players.find(p => p.id === pid);
  if (!player) return toast('Profil introuvable.');

  // PIN remis à zéro : le joueur doit en créer un nouveau
  if (!player.pin_hash) {
    const np = prompt(`Ton PIN a été réinitialisé. Choisis un nouveau PIN à 4 chiffres :`);
    if (!np) return;
    if (!/^\d{4}$/.test(np)) return toast('Le PIN doit contenir exactement 4 chiffres.');

    const c = prompt('Confirme ton nouveau PIN :');
    if (np !== c) return toast('Les deux PINs ne correspondent pas.');

    const { error } = await sb
      .from('players')
      .update({ pin_hash: await hashPin(np) })
      .eq('id', pid);

    if (error) {
      console.error(error);
      return toast(`❌ Erreur création PIN : ${error.message}`);
    }

    await loadPlayers();
    const updated = state.players.find(p => p.id === pid) || player;
    setCurrentPlayer(updated);
    toast('✅ Nouveau PIN enregistré');
    return;
  }

  if (!pin) return toast('Entre ton PIN !');

  if (!(await verifyPin(player, pin))) return toast('❌ PIN incorrect !');

  setCurrentPlayer(player);
}
function setCurrentPlayer(p) {
  state.currentPlayer=p; localStorage.setItem('nba26_player',JSON.stringify(p));
  state.showOnboarding=false;
  // Rejouer les bannières manquées pour CE joueur (clé localStorage propre à son ID)
  _bannerQueue = [];
  _bannerRunning = false;
  _currentBannerSeriesId = null;
  initFinishedSeriesCache();
  // Charger les leagues du joueur maintenant qu'on connaît son ID
  loadLeagues().then(() => {
    restoreActiveLeague();
    render();
  });
  // Afficher la bannière push après connexion (nécessite un clic utilisateur sur Android)
  setTimeout(showPushBanner, 1200);
  // Mettre à jour l'icône cloche dans le header
  setTimeout(updateHeaderPushBtn, 500);
}

// ── LEADERBOARD ──
function buildLeaderboardTimeline(playersToChart) {
  const ptsMvpR1 = Number(state.settings['points_mvp_premier_tour'] ?? 1);
  const ptsMvpSF = Number(state.settings['points_mvp_demi_finales'] ?? 2);
  const ptsMvpCF = Number(state.settings['points_mvp_finales_conference'] ?? 4);
  const ptsMvpFN = Number(state.settings['points_mvp_finales_nba'] ?? 8);
  const actualMvp = String(state.settings['actual_mvp'] ?? '').trim().toLowerCase();

  const timeline = [];
  const totals = {};
  const awardedGamePoints = new Set();
  const awardedSeriesWinnerPoints = new Set();
  const awardedSeriesExactPoints = new Set();
  const awardedMvpPoints = new Set();

  playersToChart.forEach(p => {
    totals[p.id] = 0;
  });

  const events = [];

  Object.values(state.games).flat().forEach(g => {
    if (g.status === 'finished' && g.winner) {
      events.push({
        type: 'game',
        sortDate: g.updated_at || g.start_time || '',
        game: g
      });
    }
  });

  state.series.forEach(s => {
    if (s.status === 'finished' && s.series_winner) {
      events.push({
        type: 'series',
        sortDate: s.updated_at || s.start_time || '',
        series: s
      });
    }
  });

  if (actualMvp) {
    state.mvpPredictions.forEach(mp => {
      events.push({
        type: 'mvp',
        sortDate: mp.updated_at || '',
        mvpPrediction: mp
      });
    });
  }

  events.sort((a, b) => String(a.sortDate).localeCompare(String(b.sortDate)));

  function pushSnapshot(label) {
    timeline.push({
      label,
      points: playersToChart.map(p => ({
        player_id: p.id,
        name: p.name,
        color: p.avatar_color,
        total: totals[p.id] || 0
      }))
    });
  }

  events.forEach(ev => {
    if (ev.type === 'game') {
      const g = ev.game;
      const s = state.series.find(x => x.id === g.series_id);
      if (!s) return;

      const roundPoints = getRoundPoints(s.round);
      const ptsMW = roundPoints.match;
      const keyBase = `${g.series_id}::${g.game_number}`;

      state.predictions
        .filter(pred => pred.series_id === g.series_id)
        .forEach(pred => {
          if (!playersToChart.some(p => p.id === pred.player_id)) return;
          const gp = Array.isArray(pred.game_predictions)
            ? pred.game_predictions.find(x => Number(x.game_number) === Number(g.game_number))
            : null;

          if (!gp) return;
          if (gp.predicted_winner !== g.winner) return;

          const awardKey = `${pred.player_id}::${keyBase}`;
          if (awardedGamePoints.has(awardKey)) return;

          const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === g.series_id);
          totals[pred.player_id] = (totals[pred.player_id] || 0) + ptsMW * (dd ? 2 : 1);
          awardedGamePoints.add(awardKey);
        });

      pushSnapshot(`${shortTeamName(s.team1)}-${shortTeamName(s.team2)} · M${g.game_number}`);
    }

    if (ev.type === 'series') {
      const s = ev.series;
      const roundPoints = getRoundPoints(s.round);
      const ptsSW = roundPoints.series;
      const ptsSE = roundPoints.exact;

      state.predictions
        .filter(pred => pred.series_id === s.id && playersToChart.some(p => p.id === pred.player_id))
        .forEach(pred => {
          const winKey = `${pred.player_id}::${s.id}::winner`;
          const exactKey = `${pred.player_id}::${s.id}::exact`;
          const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === s.id);
          const mult = dd ? 2 : 1;

          if (
            pred.predicted_series_winner === s.series_winner &&
            !awardedSeriesWinnerPoints.has(winKey)
          ) {
            totals[pred.player_id] = (totals[pred.player_id] || 0) + ptsSW * mult;
            awardedSeriesWinnerPoints.add(winKey);
          }

          if (
            pred.predicted_series_winner === s.series_winner &&
            Number(pred.predicted_series_games) === Number(s.series_games) &&
            !awardedSeriesExactPoints.has(exactKey)
          ) {
            totals[pred.player_id] = (totals[pred.player_id] || 0) + ptsSE * mult;
            awardedSeriesExactPoints.add(exactKey);
          }
        });

      pushSnapshot(`${shortTeamName(s.team1)}-${shortTeamName(s.team2)} · Série`);
    }

    if (ev.type === 'mvp') {
      const mp = ev.mvpPrediction;
      const predictedMvp = String(mp.predicted_mvp ?? '').trim().toLowerCase();
      if (!predictedMvp || predictedMvp !== actualMvp) return;

      const mvpKey = `${mp.player_id}::${mp.playoff_round}::${predictedMvp}`;
      if (awardedMvpPoints.has(mvpKey)) return;

      let pts = 0;
      if (mp.playoff_round === 'Premier tour') pts = ptsMvpR1;
      else if (mp.playoff_round === 'Demi-finales') pts = ptsMvpSF;
      else if (mp.playoff_round === 'Finales de conférence') pts = ptsMvpCF;
      else if (mp.playoff_round === 'Finales NBA') pts = ptsMvpFN;

      if (pts > 0) {
        totals[mp.player_id] = (totals[mp.player_id] || 0) + pts;
        awardedMvpPoints.add(mvpKey);
        pushSnapshot(`MVP · ${mp.playoff_round}`);
      }
    }
  });

  return timeline;
}

function renderLeaderboardTrendChart() {
  // Top 10 du classement actuellement affiché (global ou league)
  const TOP_N = 10;
  const filteredLb = getFilteredLeaderboard().slice(0, TOP_N);
  const topPlayerIds = new Set(filteredLb.map(p => p.id));
  const playersToChart = state.players.filter(p => topPlayerIds.has(p.id))
    // Trier dans le même ordre que le classement filtré
    .sort((a, b) => {
      const ra = filteredLb.findIndex(p => p.id === a.id);
      const rb = filteredLb.findIndex(p => p.id === b.id);
      return ra - rb;
    });

  const timeline = buildLeaderboardTimeline(playersToChart);
  const totalPlayers = getFilteredLeaderboard().length;
  const isTruncated = totalPlayers > TOP_N;

  if (!timeline.length) {
    return `
      <div class="card">
        <div style="font-size:13px;color:var(--muted)">
          Le graphique apparaîtra dès que des matchs ou séries auront été validés.
        </div>
      </div>
    `;
  }

  const width = 320;
  const height = 220;

  const padL = 28;
  const padR = 10;
  const padT = 12;
  const padB = 24;

  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allValues = timeline.flatMap(step => step.points.map(p => p.total));
  const rawMaxY = Math.max(1, ...allValues);
  const maxY = Math.ceil(rawMaxY * 1.1);

  // Axe X auto-ajusté selon le nombre d'étapes
  const xAt = i => {
    if (timeline.length <= 1) return padL + innerW / 2;
    return padL + (i / (timeline.length - 1)) * innerW;
  };

  // Axe Y auto-ajusté selon le score max
  const yAt = v => padT + innerH - (v / maxY) * innerH;

  const gridLines = 4;
  const yGrid = Array.from({ length: gridLines + 1 }, (_, i) => {
    const val = Math.round((maxY * i) / gridLines);
    const y = yAt(val);
    return `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(255,255,255,0.08)" />
      <text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="rgba(200,205,240,0.5)">${val}</text>
    `;
  }).join('');

  const xLabels = '';

  // CHART_PALETTE est déclarée globalement plus bas
  // Dash patterns variés pour différencier même si deux couleurs se ressemblent
  const DASH_PATTERNS = [
    '',           // solide
    '6,3',        // tiret court
    '2,3',        // pointillé
    '8,3,2,3',    // tiret-point
    '10,4',       // tiret long
    '4,2,4,2',    // tiret double
    '1,4',        // points espacés
    '8,3,2,3,2,3',// tiret-point-point
    '12,3',       // tiret très long
    '3,3',        // tirets égaux
    '6,2,2,2',    // tiret-micro-point
    '5,5',        // tirets larges
  ];
  const chartColorOf = idx => CHART_PALETTE[idx % CHART_PALETTE.length];
  const dashOf = idx => DASH_PATTERNS[idx % DASH_PATTERNS.length];

  const chartId = 'chart_' + Math.random().toString(36).slice(2, 7);

  const lines = playersToChart.map((player, idx) => {
    const color = chartColorOf(idx);
    const dash = dashOf(idx);
    const dashAttr = dash ? `stroke-dasharray="${dash}"` : '';
    const pts = timeline.map(step => {
      const row = step.points.find(p => p.player_id === player.id);
      return row ? row.total : 0;
    });

    const d = pts.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(v)}`).join(' ');

    

    return `
      <path class="chart-line-${chartId}" data-pidx="${idx}" d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${dashAttr} style="transition:opacity .2s,stroke-width .2s" />
    `;
  }).join('');

  const legend = playersToChart.map((player, idx) => {
    const color = chartColorOf(idx);
    const dash = dashOf(idx);
    // Miniature SVG de la ligne dans la légende
    const linePreview = `<svg width="18" height="10" style="flex-shrink:0;overflow:visible"><line x1="0" y1="5" x2="18" y2="5" stroke="${color}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ''}/></svg>`;
    return `
    <div class="chart-legend-item-${chartId}" data-pidx="${idx}" onclick="toggleChartLine('${chartId}', ${idx}, ${playersToChart.length})"
      style="display:flex;align-items:center;gap:5px;font-size:11px;cursor:pointer;padding:3px 7px;border-radius:8px;border:1px solid transparent;transition:all .15s;user-select:none">
      ${linePreview}
      <span>${player.name}</span>
    </div>`;
  }).join('');

  const lastStep = timeline[timeline.length - 1];

  return `
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px">
        <div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-size:16px;font-weight:800;text-transform:uppercase">
            Évolution
          </div>
          <div style="font-size:11px;color:var(--muted)">
            Points cumulés par étape · <span style="opacity:.6">Tap un joueur pour isoler</span>
            ${isTruncated ? `· <span style="color:var(--gold)">Top ${TOP_N} affiché</span>` : ''}
          </div>
        </div>
        <span class="badge badge-blue">${timeline.length}</span>
      </div>

      <div style="overflow-x:auto">
        <svg id="svg_${chartId}" viewBox="0 0 ${width} ${height}" style="width:100%;min-width:320px;height:auto;display:block">
          ${yGrid}
          <line x1="${padL}" y1="${height - padB}" x2="${width - padR}" y2="${height - padB}" stroke="rgba(255,255,255,0.12)" />
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${height - padB}" stroke="rgba(255,255,255,0.12)" />
          ${lines}
          ${xLabels}
        </svg>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">
        ${legend}
      </div>

      <div style="margin-top:8px;font-size:10px;color:var(--muted)">
        Dernière étape : ${lastStep.label}
      </div>
    </div>
  `;
}

function toggleChartLine(chartId, pidx, total) {
  const lines = document.querySelectorAll(`.chart-line-${chartId}`);
  const items = document.querySelectorAll(`.chart-legend-item-${chartId}`);

  // Si ce joueur est déjà isolé (seul visible), on réinitialise tout
  const onlyThisActive = [...lines].every((el, i) =>
    i === pidx ? parseFloat(el.style.opacity || 1) > 0.5 : parseFloat(el.style.opacity || 1) < 0.5
  );

  if (onlyThisActive) {
    // Réinitialiser tout
    lines.forEach(el => { el.style.opacity = '1'; el.style.strokeWidth = '2.2'; });
    items.forEach(el => { el.style.border = '1px solid transparent'; el.style.background = 'transparent'; el.style.opacity = '1'; });
  } else {
    // Isoler ce joueur
    lines.forEach((el, i) => {
      const active = i === pidx;
      el.style.opacity = active ? '1' : '0.08';
      el.style.strokeWidth = active ? '3' : '2.2';
    });
    items.forEach((el, i) => {
      const active = i === pidx;
      el.style.opacity = active ? '1' : '0.35';
      el.style.border = active ? `1px solid ${CHART_PALETTE[pidx % CHART_PALETTE.length]}44` : '1px solid transparent';
      el.style.background = active ? `${CHART_PALETTE[pidx % CHART_PALETTE.length]}18` : 'transparent';
    });
  }
}

// expose CHART_PALETTE globalement pour toggleChartLine
const CHART_PALETTE = [
  '#f5c518','#e8422a','#3d7fff','#1db954','#a78bfa','#22d3ee',
  '#fb923c','#f472b6','#4ade80','#60a5fa','#fbbf24','#f87171',
];

function _liveScoreHTML(seriesId, live) {
  const s = state.series.find(x => x.id === seriesId);
  if (!s || !live) return '';
  return `
    <div style="display:flex;align-items:center;gap:8px;background:rgba(245,158,11,0.08);
                border:1px solid rgba(245,158,11,0.25);border-radius:10px;padding:7px 10px;margin-top:8px">
      <span style="display:inline-block;width:7px;height:7px;border-radius:50%;
                   background:var(--amber);animation:pulse 1.4s infinite;flex-shrink:0"></span>
      <span style="font-size:11px;font-weight:700;color:var(--amber);text-transform:uppercase;
                   letter-spacing:0.06em;flex-shrink:0">Live · M${live.gameNumber}</span>
      <span style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:900;color:var(--text)">
        ${live.team1Score}
      </span>
      <span style="font-size:12px;color:var(--muted);font-weight:700">–</span>
      <span style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:900;color:var(--text)">
        ${live.team2Score}
      </span>
      <span style="font-size:11px;color:var(--muted);margin-left:4px">${live.periodLabel} · ${live.clock}</span>
    </div>`;
}

function _renderLeaderboardWithLive() {
  const lb = getFilteredLeaderboard();
  if (!lb.length) return '<div id="lb-live-projection"></div>';
  const hasLive = Object.keys(state.liveScores).length > 0;
  if (!hasLive) return '<div id="lb-live-projection"></div>';

  const delta = computeLiveDelta();
  // Calculer le classement projeté
  const projected = lb.map(p => ({
    ...p,
    proj_total: p.total_points + (delta[p.id]?.pts || 0),
    delta: delta[p.id]?.pts || 0,
    hasPred: delta[p.id]?.hasPred || false,
  })).sort((a, b) => b.proj_total - a.proj_total);

  // Calculer le mouvement de rang
  const currentRanks = {};
  lb.forEach((p, i) => { currentRanks[p.id] = i; });
  const projRanks = {};
  projected.forEach((p, i) => { projRanks[p.id] = i; });

  // Construire le badge LIVE avec le nom du match
  const liveSeriesNames = Object.entries(state.liveScores).map(([sid, live]) => {
    const s = state.series.find(x => x.id === sid);
    return s ? `${shortTeamName(s.team1)} ${live.team1Score} – ${live.team2Score} ${shortTeamName(s.team2)} · M${live.gameNumber} · ${live.periodLabel} ${live.clock}` : '';
  }).filter(Boolean).join(' · ');

  const cp = state.currentPlayer;

  return `<div id="lb-live-projection">
    <div class="section-label" style="color:var(--amber)">
      <span style="display:inline-block;width:7px;height:7px;border-radius:50%;
                   background:var(--amber);animation:pulse 1.4s infinite;margin-right:6px;vertical-align:middle"></span>
      Projection live
    </div>
    <div class="card" style="border-color:rgba(245,158,11,0.25);background:rgba(245,158,11,0.04)">
      <div style="font-size:11px;color:var(--amber);font-weight:600;margin-bottom:10px;
                  display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        🏀 ${liveSeriesNames}
      </div>
      ${projected.map((p, projRank) => {
        const currRank = currentRanks[p.id];
        const rankMove = currRank - projRank; // positif = monte
        const arrow = rankMove > 0 ? '↑' : rankMove < 0 ? '↓' : '–';
        const arrowColor = rankMove > 0 ? 'var(--green)' : rankMove < 0 ? 'var(--red)' : 'var(--muted)';
        const deltaStr = p.delta > 0 ? `+${p.delta}` : p.delta < 0 ? `${p.delta}` : '';
        const isMe = p.id === cp?.id;

        return `
        <div style="display:flex;align-items:center;gap:10px;padding:8px 0;
                    border-bottom:1px solid var(--border);
                    ${isMe ? 'background:rgba(232,66,42,0.05);margin:0 -16px;padding:8px 16px;' : ''}">
          <span style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;
                       min-width:22px;text-align:center;color:var(--muted)">${projRank + 1}</span>
          <span style="font-size:15px;font-weight:700;color:${arrowColor};min-width:14px;text-align:center">${arrow}</span>
          ${avatarImg(p, '32px')}
          <div style="flex:1">
            <div style="font-size:14px;font-weight:600">${p.name}${isMe ? ' <span style="font-size:10px;color:var(--accent)">toi</span>' : ''}</div>
            ${p.delta > 0
              ? `<div style="font-size:11px;color:var(--green);font-weight:700">+${p.delta} pt${p.delta > 1 ? 's' : ''} projetés</div>`
              : p.hasPred
                ? `<div style="font-size:11px;color:var(--muted)">mauvais pronostic sur ce(s) match(s)</div>`
                : `<div style="font-size:11px;color:var(--muted)">pas de pronostic sur ce(s) match(s)</div>`
            }
          </div>
          <div style="text-align:right">
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:22px;font-weight:900">${p.proj_total}</div>
            <div style="font-size:10px;color:var(--muted)">pts proj.</div>
          </div>
        </div>`;
      }).join('')}
      <div style="font-size:10px;color:var(--muted);margin-top:8px;text-align:center">
        Projection si le score actuel est le résultat final · mis à jour toutes les 30s
      </div>
    </div>
  </div>`;
}

// Tracks whether the leaderboard is in "expanded" mode (50) or "compact" mode (10)
let _lbExpanded = false;

function renderLeaderboard() {
  const lb = getFilteredLeaderboard();
  const myL = myLeagues();
  const activeLeague = state.activeLeagueId ? state.leagues.find(l => l.id === state.activeLeagueId) : null;

  // League switcher chips
  const switcherHTML = `
    <div class="league-switcher">
      <button class="league-chip global ${!state.activeLeagueId ? 'active' : ''}" onclick="setActiveLeague(null)">
        🌍 Global
        <span class="league-chip-badge">${state.leaderboard.length}</span>
      </button>
      ${myL.map(l => `
        <button class="league-chip ${state.activeLeagueId === l.id ? 'active' : ''}" onclick="setActiveLeague('${l.id}')">
          🏀 ${l.name}
          <span class="league-chip-badge">${leagueMemberCount(l.id)}</span>
        </button>`).join('')}
      <button class="league-chip" onclick="openLeaguesPanel()" style="border-style:dashed">
        + League
      </button>
    </div>`;

  if (!lb.length) {
    if (state.activeLeagueId) {
      return switcherHTML + `<div class="empty"><span class="empty-icon">🏀</span>Personne dans cette league n'a encore pronostiqué !</div>`;
    }
    return switcherHTML + `<div class="empty"><span class="empty-icon">🏆</span>Personne n'a encore pronostiqué !</div>`;
  }

  const [first,...rest]=lb;
  const cp=state.currentPlayer;

  // ── Pagination ──────────────────────────────────────────────────────
  const COMPACT = 9;   // lignes après le podium → top 10 au total (#1 podium + #2..#10)
  const EXPANDED = 49; // lignes après le podium → top 50 au total
  // Always render all rows; we'll show/hide via DOM toggle (no re-render)
  const visibleRest = rest.slice(0, EXPANDED);
  const hasMore = rest.length > COMPACT;
  const cpRankFull = lb.findIndex(p => p.id === cp?.id); // 0-based dans lb
  const cpInVisible = cp && (cpRankFull === 0 || (cpRankFull > 0 && cpRankFull <= COMPACT));
  const cpIsHidden = cp && cpRankFull > COMPACT; // le joueur existe mais est hors de la liste visible

  // Construire le Set des IDs des membres de toutes mes leagues (hors moi)
  const myLeagueIds = new Set(myL.map(l => l.id));
  const leagueMateIds = new Set(
    state.leagueMembers
      .filter(m => myLeagueIds.has(m.league_id) && m.player_id !== cp?.id)
      .map(m => m.player_id)
  );
  // En vue globale on surligne tous les coéquipiers de league, en vue league filtrée uniquement ceux de cette league
  const activeLeagueMateIds = activeLeague
    ? new Set(state.leagueMembers.filter(m => m.league_id === activeLeague.id && m.player_id !== cp?.id).map(m => m.player_id))
    : leagueMateIds;

  function lbRow(p, rank, extra) {
    const isMe = p.id === cp?.id;
    const isLeagueMate = !isMe && !state.activeLeagueId && activeLeagueMateIds.has(p.id);
    const sharedLeagues = isLeagueMate
      ? myL.filter(l => state.leagueMembers.some(m => m.league_id === l.id && m.player_id === p.id))
      : [];
    const leagueTag = isLeagueMate
      ? `<span style="font-size:9px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;background:rgba(61,127,255,0.18);border:1px solid rgba(61,127,255,0.35);color:#9ec4ff;border-radius:999px;padding:1px 7px;margin-left:5px;vertical-align:middle">🏀 ${sharedLeagues.length === 1 ? sharedLeagues[0].name : 'League'}</span>`
      : '';
    return `
      <div class="lb-row${extra ? ' lb-extra-row' : ''}" onclick="openPlayerProfile('${p.id}')" style="cursor:pointer;${isMe ? 'background:rgba(232,66,42,0.06);margin:0 -16px;padding:10px 16px;border-radius:12px;' : isLeagueMate ? 'background:rgba(61,127,255,0.05);margin:0 -16px;padding:10px 16px 10px 14px;border-radius:12px;border-left:2px solid rgba(61,127,255,0.45);' : ''}${extra && !_lbExpanded ? 'display:none;' : ''}">
        <span class="lb-rank-num" style="${isLeagueMate ? 'color:var(--blue)' : ''}">${rank}</span>
        ${avatarImg(p, '36px')}
        <div style="flex:1;min-width:0">
          <div class="lb-name">${p.name}${isMe ? ' <span style="font-size:10px;color:var(--accent)">toi</span>' : ''}${leagueTag}${_trendArrow(p.id, rank)}</div>
          <div style="font-size:11px;color:var(--muted)">${p.correct_games} bonne(s) sur ${p.total_games_predicted} matchs</div>
        </div>
        <div style="text-align:right">
          <div class="lb-pts-sm" style="${isLeagueMate ? 'color:var(--blue)' : ''}">${p.total_points}</div>
          <div class="lb-pts-lbl">pts</div>
        </div>
      </div>`;
  }

  // Bouton "Voir plus / Réduire" — manipulation DOM directe, sans re-render
  const expandBtnHTML = hasMore
    ? `<button id="lb-expand-btn" class="btn btn-ghost btn-block" style="margin-top:8px;font-size:13px" onclick="toggleLbExpanded()">
        <span id="lb-expand-label">${_lbExpanded ? '↑ Réduire' : '↓ Voir plus <span style=\'color:var(--muted);font-size:11px\'>(top 50)</span>'}</span>
      </button>`
    : '';

  // Ligne "fantôme" du joueur courant s'il est hors du top visible
  const cpAnchorHTML = cpIsHidden ? (() => {
    const cpData = lb[cpRankFull];
    return `
      <div style="display:flex;align-items:center;gap:8px;padding:6px 0 0;border-top:1px dashed var(--border2);margin-top:2px">
        <span style="font-size:10px;color:var(--muted);letter-spacing:0.06em;text-transform:uppercase;flex-shrink:0">Ta position</span>
      </div>
      <div class="lb-row" onclick="openPlayerProfile('${cpData.id}')" style="cursor:pointer;background:rgba(232,66,42,0.06);margin:0 -16px;padding:10px 16px;border-radius:12px;">
        <span class="lb-rank-num" style="color:var(--accent)">${cpRankFull + 1}</span>
        ${avatarImg(cpData, '36px')}
        <div>
          <div class="lb-name">${cpData.name} <span style="font-size:10px;color:var(--accent)">toi</span></div>
          <div style="font-size:11px;color:var(--muted)">${cpData.correct_games} bonne(s) sur ${cpData.total_games_predicted} matchs</div>
        </div>
        <div style="text-align:right">
          <div class="lb-pts-sm">${cpData.total_points}</div>
          <div class="lb-pts-lbl">pts</div>
        </div>
      </div>`;
  })() : '';

  const leagueHeaderHTML = activeLeague ? `
    <div style="margin:8px 12px 0;padding:10px 14px;background:rgba(61,127,255,0.07);
                border:1px solid rgba(61,127,255,0.2);border-radius:14px;
                display:flex;align-items:center;gap:10px">
      <span style="font-size:18px">🏀</span>
      <div style="flex:1">
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:16px;font-weight:800;text-transform:uppercase">${activeLeague.name}</div>
        <div style="font-size:11px;color:var(--muted)">${leagueMemberCount(activeLeague.id)} joueur${leagueMemberCount(activeLeague.id) > 1 ? 's' : ''} · Code : <span style="font-family:'DM Mono',monospace;color:#9ec4ff">${activeLeague.code}</span></div>
      </div>
      <button class="btn btn-sm" style="font-size:11px" onclick="navigator.clipboard?.writeText('${activeLeague.code}').then(()=>toast('📋 Code copié : ${activeLeague.code}'))">
        Copier le code
      </button>
    </div>` : '';

  return `
    ${switcherHTML}
    ${leagueHeaderHTML}
    <div class="section-label">Leader actuel</div>
    <div class="lb-podium" onclick="openPlayerProfile('${first.id}')" style="cursor:pointer">
      <div class="lb-podium-rank">#1 · En tête</div>
      <div class="lb-podium-inner">
        ${avatarImg(first, '52px', 'border:2px solid var(--gold);box-shadow:0 0 20px rgba(245,197,24,0.3);')}
        <div>
          <div class="lb-podium-name">${first.name}${first.id===cp?.id?' <span style="font-size:12px;color:var(--accent);font-family:Barlow,sans-serif;font-weight:600;text-transform:none">toi</span>':''}${_trendArrow(first.id, 1)}</div>
          <div class="lb-podium-sub">${first.correct_games} bonne(s) prédiction(s) sur ${first.total_games_predicted} matchs · <span style="color:var(--accent)">Voir profil →</span></div>
        </div>
        <div style="text-align:right">
          <div class="lb-podium-pts">${first.total_points}</div>
          <div class="lb-podium-pts-label">pts</div>
        </div>
      </div>
    </div>
    ${visibleRest.length ? `
      <div class="section-label">Classement</div>
      <div class="card">
        ${visibleRest.map((p, i) => lbRow(p, i + 2, i >= COMPACT)).join('')}
        ${cpAnchorHTML}
        ${expandBtnHTML}
      </div>` : ''}
    ${_renderLeaderboardWithLive()}
    <div class="section-label">Détail des points</div>
    <div class="card" style="overflow-x:auto">
      <table class="detail-table">
        <thead><tr>
          <th style="text-align:left">Joueur</th>
          <th>🏀 Pts Matchs</th><th>📊 Pts Série</th><th>🎯 Pts Exact</th><th>👑 MVP</th><th>Pts Total</th>
        </tr></thead>
        <tbody>${lb.slice(0, EXPANDED + 1).map(p=>`<tr onclick="openPlayerProfile('${p.id}')" style="cursor:pointer" onmouseover="this.style.background='rgba(255,255,255,0.03)'" onmouseout="this.style.background=''">
          <td style="display:flex;align-items:center;gap:8px">
            ${avatarImg(p, '24px', 'display:inline-flex;')}
            ${p.name}
          </td>
          <td style="color:var(--blue)">${p.points_games}</td>
          <td style="color:var(--accent)">${p.points_series_winner}</td>
          <td style="color:var(--green)">${p.points_series_exact}</td>
          <td style="color:var(--gold)">${p.points_mvp || 0}</td>
          <td style="font-weight:700;color:var(--text)">${p.total_points}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    ${!state.activeLeagueId ? `
        <div class="section-label">Tendance</div>
        ${renderLeaderboardTrendChart()}
    ${(() => {
      const recaps = ['Finales NBA','Finales de conférence','Demi-finales','Premier tour']
        .map(r => renderRoundRecapCard(r))
        .filter(Boolean);
      if (!recaps.length) return '';
      return `<div class="section-label">Récap par round</div>` + recaps.join('');
    })()}` : ''}`;
}

// ── PREDICTIONS ──
function renderPredictions() {
  if(!state.series.length) return `<div class="empty"><span class="empty-icon">📋</span>Aucune série disponible.<br>L'admin doit les ajouter.</div>`;
  const ROUND_ORDER = ['Premier tour','Demi-finales','Finales de conférence','Finales NBA'];
  const activeSeries = state.series.filter(s =>
    s.status !== 'finished' &&
    s.team1 && s.team1 !== 'À déterminer' &&
    s.team2 && s.team2 !== 'À déterminer'
  );
  if (!activeSeries.length) return `<div class="empty"><span class="empty-icon">✅</span>Toutes les séries sont terminées.<br>Consulte l'onglet Séries pour les résultats.</div>`;
  const rounds = [...new Set(activeSeries.map(s => s.round))].sort((a,b) => ROUND_ORDER.indexOf(a) - ROUND_ORDER.indexOf(b));
  return rounds.map(r => {
    const ss = activeSeries.filter(s => s.round === r).sort((a, b) => {
      const aLocked = isLocked(a);
      const bLocked = isLocked(b);
      if (aLocked !== bLocked) return aLocked ? 1 : -1;
      const aTime = a.start_time ? new Date(a.start_time).getTime() : Infinity;
      const bTime = b.start_time ? new Date(b.start_time).getTime() : Infinity;
      return aTime - bTime;
    });
    return '<div class="section-label">' + r + '</div>' + ss.map(s => renderPredCard(s)).join('');
  }).join('');
}

function renderPredCard(s) {
  const locked = isLocked(s);
  const mp = myPred(s.id);
  const ap = allPreds(s.id);
  const pid = s.id.replace(/-/g, '_');
  const sGames = state.games[s.id] || [];
  const roundPoints = getRoundPoints(s.round);
  const ptsSW = roundPoints.series;
  const ptsSE = roundPoints.exact;

  // Compute series score from finished games
  const finishedGames = sGames.filter(g => g.status === 'finished');
  let wins1 = 0, wins2 = 0;
  finishedGames.forEach(g => {
    if (g.winner === s.team1) wins1++;
    else if (g.winner === s.team2) wins2++;
  });
  const showSeriesScore = finishedGames.length > 0 && s.status !== 'finished';

  // Status badge
  let badge = '';
  if (s.status === 'finished') badge = `<span class="badge badge-green">✓ Terminé</span>`;
  else if (locked) badge = `<span class="badge badge-amber">🔒 Verrouillé</span>`;
  else if (s.start_time) badge = countdownBadgeHTML(s.start_time);
  else badge = `<span class="badge badge-green">Ouvert</span>`;

  let body = '';

  if (s.status === 'finished') {
    body = `
      <div class="result-box">
        <span class="result-box-trophy">🏆</span>
        <span class="result-box-text">${s.series_winner} — ${s.series_games} matchs</span>
      </div>

      ${mp ? `
        <div style="background:rgba(255,255,255,0.04);border-radius:12px;padding:12px 14px;margin-bottom:12px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:4px">
            Mon pronostic
          </div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;text-transform:uppercase;display:flex;align-items:center;gap:8px">
            ${mp.predicted_series_winner} en ${mp.predicted_series_games}
            ${myDoubleDown(s.id) ? `<span class="dd-badge">🎲 ×2</span>` : ''}
          </div>
          <div class="pts-chips">
            ${mp.predicted_series_winner === s.series_winner
              ? `<span class="pts-chip hit">+${ptsSW} vainqueur</span>`
              : `<span class="pts-chip">✗ vainqueur</span>`}
            ${(mp.predicted_series_winner === s.series_winner &&
               Number(mp.predicted_series_games) === Number(s.series_games))
              ? `<span class="pts-chip hit">+${ptsSE} score exact</span>`
              : ``}
            ${myDoubleDown(s.id) && mp.predicted_series_winner === s.series_winner
              ? `<span class="pts-chip hit" style="background:rgba(245,197,24,0.15);border-color:rgba(245,197,24,0.35);color:var(--gold)">🎲 points doublés</span>`
              : ''}
          </div>
        </div>
      ` : `
        <div style="font-size:13px;color:var(--muted);margin-bottom:12px">
          Tu n'avais pas pronostiqué cette série.
        </div>
      `}

      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted)">
          Pronostics de tout le monde
        </div>
        ${ap.length
          ? `<button class="btn btn-sm" onclick="openPredsTable('${s.id}')" style="font-size:11px;padding:5px 12px">📊 Tableau détaillé</button>`
          : ``}
      </div>

      ${ap.map(pr => {
        const pl = getPlayer(pr.player_id);
        if (!pl) return '';

        const ok = pr.predicted_series_winner === s.series_winner;
        const exact = ok && Number(pr.predicted_series_games) === Number(s.series_games);

        return `
          <div class="reveal-row">
            ${avatarImg(pl, '26px')}
            <span style="flex:1;font-weight:600">${pl.name}</span>
            <span style="font-size:12px;color:var(--muted);margin-right:8px">
              ${pr.predicted_series_winner} en ${pr.predicted_series_games}
            </span>
            <span class="badge ${exact ? 'badge-green' : ok ? 'badge-amber' : 'badge-gray'}">
              ${exact ? '🎯' : ok ? '✓' : '✗'}
            </span>
          </div>
        `;
      }).join('')}
    `;
  } else if (locked) {
    body = `
      <div class="divider"></div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted)">
          Pronostics révélés
        </div>
        ${ap.length
          ? `<button class="btn btn-sm" onclick="openPredsTable('${s.id}')" style="font-size:11px;padding:5px 12px">📊 Tableau détaillé</button>`
          : ``}
      </div>

      ${!ap.length ? `
        <div style="font-size:13px;color:var(--muted)">Aucun pronostic.</div>
      ` : ap.map(pr => {
        const pl = getPlayer(pr.player_id);
        if (!pl) return '';
        const isMe = pl.id === state.currentPlayer?.id;

        return `
          <div class="reveal-row">
            ${avatarImg(pl, '26px')}
            <span style="flex:1;font-weight:600">
              ${pl.name}${isMe ? ' <span style="font-size:10px;color:var(--accent)">toi</span>' : ''}
            </span>
            <span style="font-size:13px;font-family:'Barlow Condensed',sans-serif;font-weight:700">
              ${pr.predicted_series_winner} en ${pr.predicted_series_games}
            </span>
            ${getDoubleDown(pr.player_id, s.id) ? `<span class="dd-badge" style="margin-left:6px">🎲</span>` : ''}
          </div>
        `;
      }).join('')}
    `;
  } else {
    const tmp = predTemp[pid] || {};
    const currentWinner = tmp.winner !== undefined ? tmp.winner : (mp?.predicted_series_winner || '');
    const currentGames = tmp.games !== undefined ? tmp.games : (mp ? Number(mp.predicted_series_games) : null);
    const editing = !mp || isEditingSeries(s.id);

    if (!editing && mp) {
      body = `
        <div class="divider"></div>

        <div class="my-pred-bar" style="margin-top:4px">
          <span class="my-pred-icon">✅</span>
          <div>
            <div class="my-pred-text">${mp.predicted_series_winner} en ${mp.predicted_series_games}</div>
            <div class="my-pred-sub">Pronostic enregistré${myDoubleDown(s.id) ? ' · 🎲 Bonus risqué actif' : ''}</div>
          </div>
          ${myDoubleDown(s.id) ? `<span class="dd-badge">🎲 ×2</span>` : ''}
        </div>

        ${sGames.length ? `
          <div style="margin-top:14px">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:8px">
              Mes pronostics par match
            </div>
            ${(mp.game_predictions || []).length
              ? sGames.map(g => {
                  const gp = (mp.game_predictions || []).find(p => Number(p.game_number) === Number(g.game_number));
                  return `
                    <div class="game-row">
                      <span style="color:var(--muted);min-width:62px;font-size:12px">Match ${g.game_number}</span>
                      <span style="flex:1;font-size:12px;color:var(--muted)">${fmtDate(g.start_time)}</span>
                      <span class="badge badge-gray">${gp?.predicted_winner || '—'}</span>
                    </div>
                  `;
                }).join('')
              : `<div style="font-size:13px;color:var(--muted)">Aucun pronostic par match enregistré.</div>`
            }
          </div>
        ` : ''}

        <button class="btn btn-primary btn-block" style="margin-top:14px" onclick="startEditingSeries('${s.id}')">
          ✏️ Modifier mon pronostic
        </button>
      `;
    } else {
      body = `
        <div class="divider"></div>

        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px">
          Vainqueur de la série
        </div>
        <div class="team-picker" id="sw-${pid}">
          <button class="team-btn ${currentWinner === s.team1 ? 'selected' : ''}" onclick="pickTeam('${pid}','${s.team1}')">${s.team1}</button>
          <button class="team-btn ${currentWinner === s.team2 ? 'selected' : ''}" onclick="pickTeam('${pid}','${s.team2}')">${s.team2}</button>
        </div>

        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin:12px 0 6px">
          Score de la série
        </div>
        <div class="games-row" id="sg-${pid}">
          ${[4, 5, 6, 7].map(n => `
            <button class="games-btn ${currentGames === n ? 'selected' : ''}" onclick="pickGames('${pid}',${n})">en ${n}</button>
          `).join('')}
        </div>

        ${(currentWinner || currentGames) ? `
          <div class="my-pred-bar" style="margin-top:12px">
            <span class="my-pred-icon">📝</span>
            <div>
              <div class="my-pred-text">${currentWinner || '?'} en ${currentGames || '?'}</div>
              <div class="my-pred-sub">${mp ? 'Modification en cours' : 'Pronostic en cours'}</div>
            </div>
          </div>
        ` : ''}

        ${sGames.length ? `
          <div class="divider" style="margin-top:16px"></div>
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:8px">
            Pronostics par match
          </div>
          ${sGames.map(g => renderGamePredRow(g, s, mp, pid)).join('')}
        ` : ''}

        <button class="btn btn-primary btn-block" style="margin-top:14px" onclick="submitPred('${s.id}','${pid}','${s.team1}','${s.team2}')">
          ${mp ? '✅ Enregistrer les modifications' : '✅ Valider mes pronostics'}
        </button>

        ${(() => {
          const hasMyPred = !!mp || (predTemp[pid]?.winner && predTemp[pid]?.games);
          const isDD = !!myDoubleDown(s.id);
          const usedElsewhere = doubleDownUsedElsewhere(s.round, s.id);
          const quota = myDoubleDownForRound(s.round);
          if (usedElsewhere && !isDD) return `
            <div class="dd-info-box">
              <span>🎲</span>
              <span>Bonus risqué déjà utilisé sur ce tournoi.</span>
            </div>`;
          return `
            <button class="dd-btn ${isDD ? 'active' : ''}" onclick="toggleDoubleDown('${s.id}')">
              ${isDD
                ? '🎲 Bonus risqué activé — Cliquer pour retirer'
                : '🎲 Activer le bonus risqué (×2 pts si correct)'}
            </button>
            <div style="font-size:11px;color:var(--muted);text-align:center;margin-top:5px">
              ${isDD ? 'Tes points sur cette série seront doublés si tu trouves le bon vainqueur.' : '1 seul bonus par tournoi · Annulable avant le début de la série'}
            </div>`;
        })()}

        ${mp ? `
          <button class="btn btn-ghost btn-block" style="margin-top:8px" onclick="cancelEditSeries('${s.id}','${pid}')">
            Annuler
          </button>
        ` : ''}
      `;
    }
  }

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--muted)">
          ${s.conference && s.conference !== '—' ? s.conference + ' · ' : ''}${s.round}
        </div>
        ${badge}
      </div>

      <div class="vs-block">
        ${vsTeamHTML(s.team1, false, s.team1_seed ?? null)}
        ${showSeriesScore
          ? `<div style="display:flex;flex-direction:column;align-items:center;gap:2px">
               <div style="display:flex;align-items:center;gap:8px">
                 <span style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:900;color:${wins1>wins2?'var(--green)':wins1<wins2?'var(--muted)':'var(--text)'}">${wins1}</span>
                 <span style="font-size:13px;color:var(--muted);font-weight:700">–</span>
                 <span style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:900;color:${wins2>wins1?'var(--green)':wins2<wins1?'var(--muted)':'var(--text)'}">${wins2}</span>
               </div>
               <span style="font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:var(--amber);font-weight:700">En cours</span>
             </div>`
          : `<div class="vs-sep">VS</div>`}
        ${vsTeamHTML(s.team2, true, s.team2_seed ?? null)}
      </div>

      ${body}
    </div>
  `;
}

// État accordéon pour "Mes picks"
const myPicksOpen = {};

function renderMyPicks() {
  if (!state.currentPlayer) return '';

  const myPreds = state.predictions.filter(p => p.player_id === state.currentPlayer.id);
  const mvpRounds = ['Premier tour','Demi-finales','Finales de conférence','Finales NBA'];
  const ROUND_ORDER = ['Premier tour','Demi-finales','Finales de conférence','Finales NBA'];

  const todo = state.series.filter(s => {
    const hasPred = myPreds.some(pr => pr.series_id === s.id);
    const bothTeamsKnown = s.team1 && s.team2 && s.team1 !== 'À déterminer' && s.team2 !== 'À déterminer';
    return !hasPred && !isLockedSeriesForMyPick(s) && bothTeamsKnown;
  }).sort((a, b) => {
    const aTime = a.start_time ? new Date(a.start_time).getTime() : Infinity;
    const bTime = b.start_time ? new Date(b.start_time).getTime() : Infinity;
    return aTime - bTime;
  });

  const doneByRound = {};
  state.series.forEach(s => {
    const pred = myPreds.find(pr => pr.series_id === s.id);
    if (!pred) return;
    if (!doneByRound[s.round]) doneByRound[s.round] = [];
    doneByRound[s.round].push({ series: s, pred });
  });

  const roundsHTML = ROUND_ORDER
    .filter(r => doneByRound[r]?.length)
    .map(r => {
      const items = doneByRound[r];
      const safeId = 'mypicks_' + r.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_]/g,'');
      if (myPicksOpen[r] === undefined) {
        myPicksOpen[r] = items.some(({series}) => series.status !== 'finished');
      }
      const isOpen = myPicksOpen[r];
      const finishedCount = items.filter(({series}) => series.status === 'finished').length;
      return `
        <div style="margin:0 12px 6px">
          <button onclick="toggleMyPicksRound('${r}')"
            style="width:100%;display:flex;align-items:center;justify-content:space-between;
                   background:var(--card);border:1px solid var(--border2);border-radius:16px;
                   padding:14px 16px;cursor:pointer;transition:border-color .2s,background .2s;text-align:left"
            onmouseover="this.style.background='var(--card2)';this.style.borderColor='rgba(255,255,255,0.2)'"
            onmouseout="this.style.background='var(--card)';this.style.borderColor='var(--border2)'">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-family:'Barlow Condensed',sans-serif;font-weight:900;font-size:16px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text)">${r}</span>
              <span style="font-size:11px;color:var(--muted)">${finishedCount}/${items.length} terminée(s)</span>
            </div>
            <span style="font-size:16px;color:var(--muted);display:inline-block;transform:rotate(${isOpen?'180':'0'}deg);transition:transform .3s"
                  id="${safeId}_arrow">▼</span>
          </button>
          <div id="${safeId}_body" style="${isOpen ? '' : 'display:none'}">
            <div class="card" style="margin-top:4px">
              ${items.map(({series, pred}) => renderMyPickCard(series, pred)).join('')}
            </div>
          </div>
        </div>
      `;
    }).join('');

  return `
    <div class="section-label">🏆 Champion &amp; 👑 MVP</div>
    <div class="card" style="padding:10px 14px">
      ${mvpRounds.map(round => {
        const champPred = myChampionPred(round);
        const champTeam = champPred?.predicted_champion || '';
        const champLocked = isChampionLocked(round);
        const actualChampion = String(state.settings['actual_champion'] ?? '').trim();
        const champHit = actualChampion && champTeam.toLowerCase() === actualChampion.toLowerCase();
        const champLogo = champTeam ? teamLogo(champTeam) : null;
        const mvpPred = myMvpPred(round);
        const mvpName = mvpPred?.predicted_mvp || '';
        const mvpCandidate = MVP_CANDIDATES.find(c => c.name === mvpName);
        const mvpLocked = isMvpLocked(round);
        const actualMvpSetting = String(state.settings['actual_mvp'] ?? '').trim();
        const mvpHit = actualMvpSetting && mvpName.toLowerCase() === actualMvpSetting.toLowerCase();
        const roundShort = { 'Premier tour':'R1', 'Demi-finales':'1/2', 'Finales de conférence':'Conf.', 'Finales NBA':'Finale' }[round] || round;
        const champContent = champTeam
          ? (champLogo ? `<img src="${champLogo}" style="width:14px;height:14px;object-fit:contain;flex-shrink:0" onerror="this.style.display='none'"> <span style="max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${champTeam}</span>` : `🏀 ${champTeam}`)
          : '🏆 <span style="color:var(--muted)">Champion ?</span>';
        const champStyle = champTeam
          ? (actualChampion ? (champHit ? 'background:rgba(29,185,84,0.12);border-color:rgba(29,185,84,0.3);color:var(--green)' : 'background:rgba(232,66,42,0.1);border-color:rgba(232,66,42,0.25);color:#ff8068') : 'background:rgba(245,197,24,0.1);border-color:rgba(245,197,24,0.25);color:var(--gold)')
          : 'background:rgba(255,255,255,0.04);border-color:var(--border2);color:var(--dim)';
        const mvpContent = mvpName
          ? (mvpCandidate ? `<img src="${playerPhoto(mvpCandidate.espnId)}" style="width:14px;height:14px;border-radius:50%;object-fit:cover;object-position:top;flex-shrink:0" onerror="this.style.display='none'"> <span style="max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${mvpCandidate.short}</span>` : `👑 <span style="max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${mvpName}</span>`)
          : '👑 <span style="color:var(--muted)">MVP ?</span>';
        const mvpStyle = mvpName
          ? (actualMvpSetting ? (mvpHit ? 'background:rgba(29,185,84,0.12);border-color:rgba(29,185,84,0.3);color:var(--green)' : 'background:rgba(232,66,42,0.1);border-color:rgba(232,66,42,0.25);color:#ff8068') : 'background:rgba(61,127,255,0.1);border-color:rgba(61,127,255,0.25);color:#9ec4ff')
          : 'background:rgba(255,255,255,0.04);border-color:var(--border2);color:var(--dim)';
        return `
          <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border)">
            <span style="font-family:'Barlow Condensed',sans-serif;font-size:11px;font-weight:800;color:var(--muted);letter-spacing:0.06em;min-width:36px;text-transform:uppercase">${roundShort}</span>
            <button onclick="${champLocked && !champTeam ? '' : `openChampionPicker('${round}')`}" ${champLocked && !champTeam ? 'disabled' : ''} style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;font-family:'Barlow',sans-serif;padding:4px 9px;border-radius:999px;border:1px solid;cursor:${champLocked && !champTeam ? 'default' : 'pointer'};flex:1;min-width:0;${champStyle};transition:opacity .15s" ${champLocked && !champTeam ? '' : `onmouseover="this.style.opacity='.75'" onmouseout="this.style.opacity='1'"`}>${champContent}</button>
            <button onclick="${mvpLocked && !mvpName ? '' : `openMvpPicker('${round}')`}" ${mvpLocked && !mvpName ? 'disabled' : ''} style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;font-family:'Barlow',sans-serif;padding:4px 9px;border-radius:999px;border:1px solid;cursor:${mvpLocked && !mvpName ? 'default' : 'pointer'};flex:1;min-width:0;${mvpStyle};transition:opacity .15s" ${mvpLocked && !mvpName ? '' : `onmouseover="this.style.opacity='.75'" onmouseout="this.style.opacity='1'"`}>${mvpContent}</button>
            <span style="font-size:13px;color:var(--dim);flex-shrink:0">${(champLocked || mvpLocked) ? '🔒' : ''}</span>
          </div>
        `;
      }).join('')}
    </div>

    <div class="section-label">Mes pronostics</div>
    ${roundsHTML || `<div class="empty"><span class="empty-icon">🧠</span>Aucun pronostic pour l'instant</div>`}

    <div class="section-label">À compléter</div>
    ${todo.length ? `
      <div class="card">
        ${todo.map(s => `
          <div class="lb-row">
            <div style="flex:1">
              <div style="font-weight:600">${s.team1} vs ${s.team2}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:2px">
                ${s.conference && s.conference !== '—' ? `${s.conference} · ` : ''}${s.round}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
              ${s.start_time ? countdownBadgeHTML(s.start_time) : ''}
              <button class="btn btn-sm" onclick="navTo('predictions')">Faire →</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : `<div class="empty"><span class="empty-icon">✅</span>Tout est complété</div>`}
  `;
}

function toggleMyPicksRound(round) {
  myPicksOpen[round] = !myPicksOpen[round];
  const safeId = 'mypicks_' + round.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_]/g,'');
  const body = document.getElementById(safeId + '_body');
  const arrow = document.getElementById(safeId + '_arrow');
  if (body) body.style.display = myPicksOpen[round] ? '' : 'none';
  if (arrow) arrow.style.transform = myPicksOpen[round] ? 'rotate(180deg)' : 'rotate(0deg)';
}


function renderMyPickCard(s, p) {
  const allGames = state.games[s.id] || [];
  const isFinished = s.status === 'finished';
  const isLocked = s.status === 'locked' || isLockedSeriesForMyPick(s);

  // Ne montrer que les matchs pertinents :
  // - Si la série est terminée : uniquement les matchs joués
  // - Sinon : matchs joués + prochain match à venir (premier non terminé)
  let games;
  if (isFinished) {
    games = allGames.filter(g => g.status === 'finished');
  } else {
    const played = allGames.filter(g => g.status === 'finished');
    const nextGame = allGames.find(g => g.status !== 'finished');
    games = nextGame ? [...played, nextGame] : played;
  }
  games = games.slice().sort((a, b) => a.game_number - b.game_number);

  const roundPoints = getRoundPoints(s.round);
  const ptsMW = roundPoints.match;
  const ptsSW = roundPoints.series;
  const ptsSE = roundPoints.exact;

  let pointsGames = 0;
  let pointsSeriesWinner = 0;
  let pointsSeriesExact = 0;

  const gamePreds = p.game_predictions || [];

  allGames.forEach(g => {
    if (g.status !== 'finished' || !g.winner) return;
    const gp = gamePreds.find(x => Number(x.game_number) === Number(g.game_number));
    if (gp && gp.predicted_winner === g.winner) pointsGames += ptsMW;
  });

  if (isFinished && s.series_winner) {
    if (p.predicted_series_winner === s.series_winner) {
      pointsSeriesWinner = ptsSW;
      if (Number(p.predicted_series_games) === Number(s.series_games)) {
        pointsSeriesExact = ptsSE;
      }
    }
  }

  const hasDD = !!myDoubleDown(s.id);
  const ddActive = hasDD && pointsSeriesWinner > 0;
  const displayGames = ddActive ? pointsGames * 2 : pointsGames;
  const displaySW = ddActive ? pointsSeriesWinner * 2 : pointsSeriesWinner;
  const displaySE = ddActive ? pointsSeriesExact * 2 : pointsSeriesExact;
  const displayTotal = displayGames + displaySW + displaySE;

  let statusBadge = '';
  if (isFinished) statusBadge = `<span class="badge badge-green">Terminé</span>`;
  else if (isLocked) statusBadge = `<span class="badge badge-amber">Verrouillé</span>`;
  else statusBadge = `<span class="badge badge-blue">Ouvert</span>`;

  // Résultat réel vs pronostic (série terminée)
  const predWinOk = isFinished && p.predicted_series_winner === s.series_winner;
  const predExactOk = predWinOk && Number(p.predicted_series_games) === Number(s.series_games);

  return `
    <div style="padding:12px 0;border-bottom:1px solid var(--border)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px">
        <div>
          <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em">
            ${s.conference && s.conference !== '—' ? `${s.conference} · ` : ''}${s.round}
          </div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:800;line-height:1.1">
            ${s.team1} <span style="color:var(--muted)">vs</span> ${s.team2}
          </div>
        </div>
        ${statusBadge}
      </div>

      ${isFinished ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
          <div style="background:rgba(255,255,255,0.04);border:1px solid var(--border);border-radius:12px;padding:10px 12px">
            <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px">Mon prono</div>
            <div style="font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px">
              🧠 ${p.predicted_series_winner} en ${p.predicted_series_games}
              ${hasDD ? `<span class="dd-badge" style="font-size:9px">🎲</span>` : ''}
            </div>
          </div>
          <div style="background:rgba(29,185,84,0.07);border:1px solid rgba(29,185,84,0.2);border-radius:12px;padding:10px 12px">
            <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px">Résultat réel</div>
            <div style="font-size:14px;font-weight:700;color:var(--green)">
              🏆 ${s.series_winner} en ${s.series_games}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <span class="pts-chip ${displayGames > 0 ? 'hit' : ''}">🏀 Matchs : +${displayGames}</span>
          <span class="pts-chip ${displaySW > 0 ? 'hit' : ''}">📊 Série : ${predWinOk ? '+' + displaySW + ' ✓' : '✗'}</span>
          <span class="pts-chip ${displaySE > 0 ? 'hit' : ''}">🎯 Exact : ${predExactOk ? '+' + displaySE + ' ✓' : '✗'}</span>
          ${ddActive ? `<span class="pts-chip hit" style="background:rgba(245,197,24,0.15);border-color:rgba(245,197,24,0.35);color:var(--gold)">🎲 doublé !</span>` : ''}
        </div>
      ` : `
        <div style="background:rgba(255,255,255,0.04);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:10px">
          <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px">Mon pronostic</div>
          <div style="font-size:15px;font-weight:700;display:flex;align-items:center;gap:8px">
            🧠 ${p.predicted_series_winner} en ${p.predicted_series_games}
            ${hasDD ? `<span class="dd-badge">🎲 ×2</span>` : ''}
          </div>
          ${hasDD ? `
            <div class="dd-info-box" style="margin-top:8px">
              <span>🎲</span><span>Bonus risqué activé — points doublés si tu trouves le bon vainqueur</span>
            </div>
          ` : ''}
        </div>
      `}

      ${games.length ? `
        <div style="margin-top:4px">
          <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">
            Mes matchs
          </div>
          ${games.map(g => {
            const gp = gamePreds.find(x => Number(x.game_number) === Number(g.game_number));
            const predicted = gp?.predicted_winner || '—';
            const correct = g.status === 'finished' && gp && gp.predicted_winner === g.winner;
            return `
              <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.04);font-size:12px">
                <span style="color:var(--muted);min-width:52px">M${g.game_number}</span>
                <span style="flex:1;font-weight:600">${predicted}</span>
                ${g.status === 'finished'
                  ? `<span style="font-size:11px;color:var(--muted)">${g.winner}</span>
                     <span class="badge ${correct ? 'badge-green' : 'badge-red'}">${correct ? '✓' : '✗'}</span>`
                  : `<span class="badge badge-gray">à venir</span>`}
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}

      ${isFinished ? `
        <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:12px;color:var(--muted)">Total gagné sur cette série</span>
          <span style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800;color:${ddActive ? 'var(--gold)' : displayTotal > 0 ? 'var(--green)' : 'var(--muted)'}">
            +${displayTotal}${ddActive ? ' 🎲' : ''}
          </span>
        </div>
      ` : `
        <div style="margin-top:10px;font-size:12px;color:var(--muted)">
          ${isLocked ? 'Les pronostics sont verrouillés pour cette série.' : 'Cette série est encore en cours.'}
        </div>
      `}
    </div>
  `;
}

function getMatchup(g, s) {
  // L'equipe avec le seed le plus bas a l'avantage du terrain (M1,2,5,7 a domicile)
  const seed1 = getTeamSeed(s.team1, s, 1);
  const seed2 = getTeamSeed(s.team2, s, 2);
  // Si seeds inconnus, team1 a l'avantage par defaut
  const homeTeam = (seed1 != null && seed2 != null && seed2 < seed1) ? s.team2 : s.team1;
  const awayTeam = (seed1 != null && seed2 != null && seed2 < seed1) ? s.team1 : s.team2;
  const homeGames = [1,2,5,7];
  const home = homeGames.includes(Number(g.game_number)) ? homeTeam : awayTeam;
  const away = homeGames.includes(Number(g.game_number)) ? awayTeam : homeTeam;
  return `${away} @ ${home}`;
}

function renderGamePredRow(g, s, mp, pid) {
  const gamePreds = mp?.game_predictions||[];
  const gpKey = `gp_${s.id}`;
  const tmpGP = predTemp[gpKey]?.gamePreds||{};
  // BUG FIX: check tempState first, then saved pred
  const savedGP = gamePreds.find(p=>Number(p.game_number)===Number(g.game_number));
  const myGWinner = tmpGP[g.game_number] || savedGP?.predicted_winner || null;
  const gid = `gp_${s.id.replace(/-/g,'_')}_g${g.game_number}`;
  const matchup = getMatchup(g, s);

  if(g.status==='finished') {
    const ok=myGWinner===g.winner;
    return `<div class="game-row">
      <span style="color:var(--muted);min-width:62px;font-size:12px">Match ${g.game_number}<br><span style="font-size:10px;opacity:0.7">${matchup}</span></span>
      <span style="flex:1;font-size:12px;font-weight:600">🏆 ${g.winner}</span>
      ${myGWinner?`<span class="badge ${ok?'badge-green':'badge-gray'}">${myGWinner} ${ok?'✓':'✗'}</span>`:'<span style="color:var(--muted);font-size:12px">—</span>'}
    </div>`;
  } else if(isGameLocked(g)) {
    return `<div class="game-row">
      <span style="color:var(--muted);min-width:62px;font-size:12px">Match ${g.game_number}<br><span style="font-size:10px;opacity:0.7">${matchup}</span></span>
      <span style="flex:1;font-size:11px;color:var(--muted)">${fmtDate(g.start_time)}</span>
      ${myGWinner?`<span class="badge badge-amber">🔒 ${myGWinner}</span>`:`<span class="badge badge-gray">—</span>`}
    </div>`;
  } else {
    return `<div style="padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="font-size:11px;color:var(--muted);margin-bottom:6px">Match ${g.game_number} · ${matchup} · ${fmtDate(g.start_time)}</div>
      <div class="team-picker" id="${gid}">
        <button class="team-btn ${myGWinner===s.team1?'selected':''}" onclick="pickGameWinner('${s.id}','${gid}',${g.game_number},'${s.team1}')">${s.team1}</button>
        <button class="team-btn ${myGWinner===s.team2?'selected':''}" onclick="pickGameWinner('${s.id}','${gid}',${g.game_number},'${s.team2}')">${s.team2}</button>
      </div>
    </div>`;
  }
}

// BUG FIX: pickers update predTemp AND DOM without full re-render
function pickTeam(pid, team) {
  if (!predTemp[pid]) predTemp[pid] = {};
  predTemp[pid].winner = team;

  document.querySelectorAll(`#sw-${pid} .team-btn`).forEach(b => {
    b.classList.toggle('selected', b.textContent.trim() === team);
  });

  const card = document.querySelector(`#sw-${pid}`)?.closest('.card');
  const previewText = card?.querySelector('.my-pred-text');
  if (previewText) {
    const currentGames = predTemp[pid].games;
    const previousText = previewText.textContent || '';
    const match = previousText.match(/en (\d+)/);
    const gamesText = currentGames || (match ? match[1] : '?');
    previewText.textContent = `${team} en ${gamesText}`;
  }
}

function pickGames(pid, n) {
  if (!predTemp[pid]) predTemp[pid] = {};
  predTemp[pid].games = n;

  document.querySelectorAll(`#sg-${pid} .games-btn`).forEach(b => {
    b.classList.toggle('selected', b.textContent.trim() === `en ${n}`);
  });

  const card = document.querySelector(`#sg-${pid}`)?.closest('.card');
  const previewText = card?.querySelector('.my-pred-text');
  if (previewText) {
    const previousText = previewText.textContent || '';
    const teamText = previousText.split(' en ')[0] || '?';
    previewText.textContent = `${teamText} en ${n}`;
  }
}

function pickGameWinner(seriesId, gid, gameNumber, team) {
  const key = `gp_${seriesId}`;
  if (!predTemp[key]) predTemp[key] = {};
  if (!predTemp[key].gamePreds) predTemp[key].gamePreds = {};

  predTemp[key].gamePreds[gameNumber] = team;

  document.querySelectorAll(`#${gid} .team-btn`).forEach(b => {
    b.classList.toggle('selected', b.textContent.trim() === team);
  });
}
async function submitPred(seriesId, pid, team1, team2) {
  const mp = myPred(seriesId);
  const tmp = predTemp[pid] || {};

  const winner = tmp.winner !== undefined ? tmp.winner : mp?.predicted_series_winner;
  const games = tmp.games !== undefined ? tmp.games : (mp ? Number(mp.predicted_series_games) : null);

  if (!winner) return toast('Choisis le vainqueur !');
  if (!games) return toast('Choisis le nombre de matchs !');

  const gpKey = `gp_${seriesId}`;
  const tmpGP = predTemp[gpKey]?.gamePreds || {};
  const existingGP = mp?.game_predictions || [];
  const sGames = state.games[seriesId] || [];

  const gamePredsList = sGames.map(g => {
    const tw = tmpGP[g.game_number];
    const ew = existingGP.find(p => Number(p.game_number) === Number(g.game_number))?.predicted_winner;
    const pw = tw || ew || null;
    return pw ? { game_number: Number(g.game_number), predicted_winner: pw } : null;
  }).filter(Boolean);

  // ✅ Nouveau verrou : obliger tous les matchs à être pronostiqués
  const unlockedGames = sGames.filter(g => g.status !== 'finished');

  const missingGameNumbers = unlockedGames
    .filter(g => {
      const gp = gamePredsList.find(p => Number(p.game_number) === Number(g.game_number));
      return !gp || !gp.predicted_winner;
    })
    .map(g => g.game_number);

  if (missingGameNumbers.length) {
    return toast('Tu dois renseigner les 7 matchs avant de valider.');
  }

  const ok = await savePrediction(seriesId, winner, games, gamePredsList);
  if (!ok) return;

  delete predTemp[pid];
  delete predTemp[`gp_${seriesId}`];
  stopEditingSeries(seriesId);

  render();
}

function toggleGameDetail(id) {
  const el = document.getElementById(id);
  const ch = document.getElementById(id + '_ch');
  if (!el) return;
  const open = el.style.display === 'none' || el.style.display === '';
  el.style.display = open ? 'block' : 'none';
  if (ch) ch.textContent = open ? '▲' : '▼';
}

function openPredsTable(seriesId) {
  const s = state.series.find(x => x.id === seriesId);
  if (!s) return;
  const sGames = state.games[seriesId] || [];
  const ap = state.predictions.filter(p => p.series_id === seriesId);
  const cp = state.currentPlayer;

  // Build header columns: Serie col + game cols
  // Only show games up to the last played one (or all 7 if none played)
  const maxGame = sGames.length ? Math.max(...sGames.map(g => g.game_number)) : 7;
  const gameCols = sGames.slice(0, maxGame);

  // Header row
  const thGames = gameCols.map(g => {
    const isFinished = g.status === 'finished';
    return `<th>${isFinished ? '🏆' : ''}<br>M${g.game_number}</th>`;
  }).join('');

  // Result row (actual results)
  const tdResults = gameCols.map(g => {
    if (g.status !== 'finished') return `<td><span class="pt-cell empty">—</span></td>`;
    return `<td><span class="pt-cell hit" style="background:rgba(29,185,84,0.2);color:var(--green);border-color:rgba(29,185,84,0.4)">${shortTeamName(g.winner)}</span></td>`;
  }).join('');

  // Player rows
  const playerRows = ap.map(pr => {
    const pl = getPlayer(pr.player_id);
    if (!pl) return '';
    const isMe = pl.id === cp?.id;
    const gamePreds = Array.isArray(pr.game_predictions) ? pr.game_predictions : [];
    const isSeriesFinished = s.status === 'finished';
    const seriesHit = isSeriesFinished && pr.predicted_series_winner === s.series_winner;
    const seriesExact = seriesHit && Number(pr.predicted_series_games) === Number(s.series_games);
    const seriesCls = seriesExact ? 'series-exact' : seriesHit ? 'series-hit' : '';

    const tdGames = gameCols.map(g => {
      const gp = gamePreds.find(p => Number(p.game_number) === Number(g.game_number));
      const pred = gp?.predicted_winner;
      if (!pred) return `<td><span class="pt-cell empty">—</span></td>`;
      if (g.status !== 'finished') return `<td><span class="pt-cell pending">${shortTeamName(pred)}</span></td>`;
      const hit = pred === g.winner;
      return `<td><span class="pt-cell ${hit ? 'hit' : 'miss'}">${shortTeamName(pred)}</span></td>`;
    }).join('');

    return `<tr>
      <td>
        <div class="pt-player">
          ${avatarImg(pl, '26px')}
          <div class="pt-name">${pl.name}${isMe ? ' <span style="font-size:9px;color:var(--accent)">toi</span>' : ''}</div>
        </div>
      </td>
      <td><span class="pt-series ${seriesCls}">${shortTeamName(pr.predicted_series_winner)} en ${pr.predicted_series_games}</span></td>
      ${tdGames}
    </tr>`;
  }).join('');

  const html = `
    <div class="preds-overlay" id="preds-overlay" onclick="closePredsTable(event)">
      <div class="preds-sheet" onclick="event.stopPropagation()">
        <div class="preds-sheet-handle"></div>
        <div class="preds-sheet-header">
          <div>
            <div class="preds-sheet-title">
              ${s.team1} <span style="color:var(--muted);font-weight:400">vs</span> ${s.team2}
            </div>
            <div class="preds-sheet-sub">
              ${s.conference && s.conference !== '—' ? s.conference + ' · ' : ''}${s.round}
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" onclick="document.getElementById('preds-overlay').remove()">✕</button>
        </div>
        <div class="preds-table-wrap">
          <table class="preds-table">
            <thead>
              <tr>
                <th>Joueur</th>
                <th>Série</th>
                ${thGames}
              </tr>
            </thead>
            <tbody>
              ${s.status === 'finished' || sGames.some(g => g.status === 'finished') ? `
              <tr class="result-row">
                <td style="font-size:10px;color:var(--muted);font-weight:700;letter-spacing:0.06em;text-transform:uppercase">Résultat</td>
                <td>${s.status === 'finished' ? `<span class="pt-series series-hit">${shortTeamName(s.series_winner)} en ${s.series_games}</span>` : '<span style="color:var(--dim);font-size:11px">En cours</span>'}</td>
                ${tdResults}
              </tr>` : ''}
              ${playerRows}
            </tbody>
          </table>
        </div>
        <div style="padding:10px 16px 0;font-size:11px;color:var(--muted)">
  <span class="pt-cell hit">bon</span>
  <span class="pt-cell miss" style="margin-left:6px">raté</span>
  <span class="pt-cell pending" style="margin-left:6px">à venir</span>
</div>
        <div style="padding:14px 16px 0;flex-shrink:0">
          <button class="btn btn-ghost btn-block btn-sm" onclick="document.getElementById('preds-overlay').remove()">Fermer</button>
        </div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
}

function closePredsTable(e) {
  if (e.target.id === 'preds-overlay') document.getElementById('preds-overlay').remove();
}

function cancelEditSeries(seriesId, pid) {
  delete predTemp[pid];
  delete predTemp[`gp_${seriesId}`];
  stopEditingSeries(seriesId);
  render();
}

// ── SERIES PAGE ──
function toggleLbExpanded() {
  _lbExpanded = !_lbExpanded;
  const extras = document.querySelectorAll('.lb-extra-row');
  const btn = document.getElementById('lb-expand-btn');
  const label = document.getElementById('lb-expand-label');

  if (_lbExpanded) {
    // Show extra rows with a smooth transition
    extras.forEach((el, i) => {
      el.style.display = 'flex';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = `opacity .25s ease ${i * 18}ms, transform .25s ease ${i * 18}ms`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.opacity = '1';
        el.style.transform = 'translateY(0)';
      }));
    });
    if (label) label.innerHTML = '↑ Réduire';
  } else {
    // Hide extra rows instantly (scroll back up first)
    extras.forEach(el => {
      el.style.display = 'none';
      el.style.opacity = '';
      el.style.transform = '';
      el.style.transition = '';
    });
    if (label) label.innerHTML = '↓ Voir plus <span style="color:var(--muted);font-size:11px">(top 50)</span>';
    // Scroll the leaderboard card into view
    if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }
}

function toggleSeriesRound(round) {
  const safeId = round.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_]/g,'');
  const body   = document.getElementById('sr-body-' + safeId);
  const arrow  = document.getElementById('sr-arrow-' + safeId);
  if (!body) return;

  const isOpen = seriesPageOpen[round] !== false;
  seriesPageOpen[round] = !isOpen;

  if (isOpen) {
    body.style.maxHeight = body.scrollHeight + 'px';
    body.style.overflow  = 'hidden';
    requestAnimationFrame(() => {
      body.style.transition = 'max-height .35s cubic-bezier(.4,0,.2,1), opacity .28s ease';
      body.style.maxHeight  = '0';
      body.style.opacity    = '0';
    });
    if (arrow) { arrow.style.transition = 'transform .35s ease'; arrow.style.transform = 'rotate(0deg)'; }
  } else {
    body.style.maxHeight  = '0';
    body.style.overflow   = 'hidden';
    body.style.opacity    = '0';
    body.style.display    = 'block';
    body.style.transition = 'max-height .38s cubic-bezier(.4,0,.2,1), opacity .3s ease';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.opacity   = '1';
      });
    });
    body.addEventListener('transitionend', () => {
      body.style.overflow  = 'visible';
      body.style.maxHeight = 'none';
    }, { once: true });
    if (arrow) { arrow.style.transition = 'transform .35s ease'; arrow.style.transform = 'rotate(180deg)'; }
  }
}

function renderSeriesPageInner() {
  const ROUND_ORDER = ['Premier tour','Demi-finales','Finales de conférence','Finales NBA'];
  const rounds = [...new Set(state.series.map(s => s.round))]
    .sort((a,b) => ROUND_ORDER.indexOf(a) - ROUND_ORDER.indexOf(b));

  return rounds.map(r => {
    const seriesInRound = state.series.filter(s => s.round === r);

    // Round-level status: finished if all done, live if any locked/live, upcoming otherwise
    const allFinished = seriesInRound.every(s => s.status === 'finished');
    const anyLive     = seriesInRound.some(s => {
      if (s.status === 'finished') return false;
      if (isLocked(s)) return true;
      return false;
    });
    const roundBadge = allFinished
      ? `<span class="badge badge-green">✓ Terminé</span>`
      : anyLive
        ? `<span class="badge badge-amber" style="gap:6px"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--amber);animation:pulse 1.4s infinite"></span>En cours</span>`
        : `<span class="badge badge-gray">À venir</span>`;

    // Count finished series
    const finishedCount = seriesInRound.filter(s => s.status === 'finished').length;
    const total = seriesInRound.length;

    const isOpen = seriesPageOpen[r] !== false; // open by default
    if (seriesPageOpen[r] === undefined) seriesPageOpen[r] = true;

    const seriesHTML = seriesInRound.map(s => {
      const allGames = state.games[s.id] || [];
      const preds = allPreds(s.id);
      const locked = isLocked(s);

      // Compute live score from finished games
      const finishedGames = allGames.filter(g => g.status === 'finished');
      let wins1 = 0, wins2 = 0;
      finishedGames.forEach(g => {
        if (g.winner === s.team1) wins1++;
        else if (g.winner === s.team2) wins2++;
      });

      // Series status label + badge
      let statusBadge = '';
      if (s.status === 'finished') {
        statusBadge = `<span class="badge badge-green">✓ Terminé</span>`;
      } else if (locked && finishedGames.length > 0) {
        statusBadge = `<span class="badge badge-amber" style="gap:5px"><span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--amber);animation:pulse 1.4s infinite"></span>En cours</span>`;
      } else if (locked) {
        statusBadge = `<span class="badge badge-amber">🔒 Verrouillé</span>`;
      } else {
        statusBadge = `<span class="badge badge-green">Ouvert</span>`;
      }

      // Score display
      const showScore = finishedGames.length > 0;
      const scoreHTML = showScore
        ? `<div style="display:flex;align-items:center;gap:8px;margin:8px 0">
            <span style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:900;color:${wins1>wins2?'var(--green)':wins1<wins2?'var(--muted)':'var(--text)'}">${wins1}</span>
            <span style="font-size:14px;color:var(--muted);font-weight:700">–</span>
            <span style="font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:900;color:${wins2>wins1?'var(--green)':wins2<wins1?'var(--muted)':'var(--text)'}">${wins2}</span>
          </div>`
        : '';

      // Filter games to display:
      // - If finished: only show played games (hide unplayed ones)
      // - If in progress: show played + next upcoming (first non-finished)
      // - If upcoming: show nothing (no games played yet)
      let gamesToShow = [];
      if (s.status === 'finished') {
        gamesToShow = allGames.filter(g => g.status === 'finished');
      } else if (locked) {
        const nextGame = allGames.find(g => g.status !== 'finished');
        gamesToShow = [
          ...allGames.filter(g => g.status === 'finished'),
          ...(nextGame ? [nextGame] : [])
        ];
      }
      // sort by game_number
      gamesToShow.sort((a,b) => a.game_number - b.game_number);

      const gamesHTML = gamesToShow.length ? `
        <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px">
          ${gamesToShow.map(g => `
            <div class="game-row">
              <span style="min-width:62px;font-size:12px;color:var(--muted)">Match ${g.game_number}</span>
              <span style="flex:1;font-size:12px;color:var(--muted)">${g.start_time ? fmtDate(g.start_time) : ''}</span>
              ${g.status === 'finished'
                ? `<span class="badge badge-green">🏆 ${g.winner}</span>`
                : isGameLocked(g)
                  ? `<span class="badge badge-amber">🔒 À venir</span>`
                  : `<span class="badge badge-gray">À venir</span>`}
            </div>`).join('')}
          ${(() => {
            const live = state.liveScores[s.id];
            return live ? `<div id="live-score-${s.id}">${_liveScoreHTML(s.id, live)}</div>` : `<div id="live-score-${s.id}"></div>`;
          })()}
        </div>` : `<div id="live-score-${s.id}">${state.liveScores[s.id] ? _liveScoreHTML(s.id, state.liveScores[s.id]) : ''}</div>`;

      return `<div class="card" style="margin-top:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--muted)">
            ${s.conference && s.conference !== '—' ? s.conference + ' · ' : ''}${s.round}
          </span>
          ${statusBadge}
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1">
            ${vsTeamHTML(s.team1, false, s.team1_seed ?? null)}
          </div>
          ${showScore
            ? scoreHTML
            : `<div class="vs-sep">VS</div>`}
          <div style="flex:1;display:flex;justify-content:flex-end">
            ${vsTeamHTML(s.team2, true, s.team2_seed ?? null)}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center">
          <span class="badge badge-gray">${preds.length} pronostic(s)</span>
          ${s.start_time ? `<span class="badge badge-blue">⏰ ${fmtDate(s.start_time)}</span>` : ''}
          ${finishedGames.length > 0 ? `<button class="btn btn-sm" style="margin-left:auto;font-size:11px;padding:5px 12px;border-radius:10px" onclick="openSeriesStats('${s.id}','${s.team1}','${s.team2}')">📊 Stats ESPN</button>` : ''}
        </div>
        ${gamesHTML}
      </div>`;
    }).join('');

    const safeId = r.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_]/g,'');
    return `
      <div style="margin:0 12px 6px">
        <button onclick="toggleSeriesRound('${r}')"
          style="width:100%;display:flex;align-items:center;justify-content:space-between;
                 background:var(--card);border:1px solid var(--border2);border-radius:16px;
                 padding:14px 16px;cursor:pointer;transition:border-color .2s,background .2s;text-align:left"
          onmouseover="this.style.background='var(--card2)';this.style.borderColor='rgba(255,255,255,0.2)'"
          onmouseout="this.style.background='var(--card)';this.style.borderColor='var(--border2)'">
          <div style="display:flex;align-items:center;gap:10px">
            <span style="font-family:'Barlow Condensed',sans-serif;font-weight:900;font-size:16px;
                         text-transform:uppercase;letter-spacing:0.05em;color:var(--text)">${r}</span>
            ${roundBadge}
            <span style="font-size:11px;color:var(--muted)">${finishedCount}/${total}</span>
          </div>
          <span id="sr-arrow-${safeId}" style="font-size:16px;color:var(--muted);
                       transform:rotate(${isOpen?'180':'0'}deg);display:inline-block">▼</span>
        </button>
        <div id="sr-body-${safeId}"
             style="margin-top:2px;${isOpen?'':'display:none;max-height:0;overflow:hidden;opacity:0'}">
          ${seriesHTML}
        </div>
      </div>`;
  }).join('');
}

function renderSeriesPage() {
  if(!state.series.length) return `<div class="empty"><span class="empty-icon">🏀</span>Aucune série ajoutée.<br>L'admin peut en ajouter.</div>`;
  return `<div id="series-page-content" style="padding-top:12px">${renderSeriesPageInner()}</div>`;
}

// ── ADMIN ──
function renderAdmin() {
  if(!state.adminAuthed) return `
    <div style="padding:24px 12px">
      <div class="card">
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:22px;font-weight:800;margin-bottom:16px">🔐 Zone Admin</div>
        <label>Code d'accès</label>
        <input type="password" id="admin-code-input" placeholder="••••••" style="margin-top:5px;margin-bottom:14px" onkeydown="if(event.key==='Enter')checkAdmin()">
        <button class="btn btn-primary btn-block" onclick="checkAdmin()">Accéder →</button>
      </div>
    </div>`;

  return `<div>
    <div class="admin-tabs">
      <button class="btn ${state.adminPage==='series'?'btn-primary':'btn-ghost'} btn-sm" onclick="setAP('series')">Séries & Matchs</button>
      <button class="btn ${state.adminPage==='settings'?'btn-primary':'btn-ghost'} btn-sm" onclick="setAP('settings')">Paramètres</button>
      <button class="btn ${state.adminPage==='notifs'?'btn-primary':'btn-ghost'} btn-sm" onclick="setAP('notifs')">🔔 Notifs</button>
    </div>
    ${state.adminPage==='series'?renderAdminSeries():state.adminPage==='notifs'?renderAdminNotifs():renderAdminSettings()}
  </div>`;
}

function setAP(p){
  state.adminPage=p;
  render();
  if (p === 'notifs') setTimeout(loadPushSubsList, 100);
}

async function checkAdmin() {
  const input = document.getElementById('admin-code-input');
  const code = (input?.value || '').trim();

  if (!code) return toast('❌ Entre le code admin');

  const storedRaw = state.settings['admin_password'];
  const stored = String(storedRaw ?? '').trim();

  if (!stored) {
    toast("❌ Aucun mot de passe admin n'est configuré");
    return;
  }

  // Comparer en hashant ce que l'utilisateur a tapé
  const hashed = await sha256(code);
  const match = stored.startsWith('$sha256$') ? stored === '$sha256$' + hashed : code === stored;

  if (match) {
    state.adminAuthed = true;
    state.currentPage = 'admin';
    render();
    return;
  }

  toast('❌ Code incorrect');
}


function renderAdminCard(s) {
  const locked=isLocked(s), games=state.games[s.id]||[], sid=s.id.replace(/-/g,'_');

  // Compute current wins from finished games
  const finishedGames = games.filter(g => g.status === 'finished');
  let wins1 = 0, wins2 = 0;
  finishedGames.forEach(g => {
    if (g.winner === s.team1) wins1++;
    else if (g.winner === s.team2) wins2++;
  });
  const autoWinner = wins1 >= 4 ? s.team1 : wins2 >= 4 ? s.team2 : null;
  const autoGames  = autoWinner ? wins1 + wins2 : null;

  // Only show games that are relevant: all finished + the next one (if series not done)
  // Actually show all 7, but grey out unreachable ones
  const seriesOver = s.status === 'finished' || !!autoWinner;

  const resolvedSeed1 = getTeamSeed(s.team1, s, 1);
  const resolvedSeed2 = getTeamSeed(s.team2, s, 2);
  const seedDisplay = (resolvedSeed1 != null && resolvedSeed2 != null)
    ? `<span style="font-size:11px;color:var(--muted)">🏠 Avantage terrain : <strong style="color:var(--text)">${resolvedSeed1 < resolvedSeed2 ? s.team1 : s.team2}</strong> <span style="opacity:0.5">(#${Math.min(resolvedSeed1,resolvedSeed2)} vs #${Math.max(resolvedSeed1,resolvedSeed2)})</span></span>`
    : `<span style="font-size:11px;color:var(--amber)">⚠ Équipe(s) absente(s) de team_seeds</span>`;

  return `<div class="card">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <span style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;flex:1">${s.team1} <span style="color:var(--muted);font-size:14px">vs</span> ${s.team2}</span>
      ${s.status==='finished'?`<span class="badge badge-green">Terminé</span>`:locked?`<span class="badge badge-amber">Verrouillé</span>`:`<span class="badge badge-blue">Ouvert</span>`}
    </div>
    <div style="margin-bottom:10px">${seedDisplay}</div>
    ${s.status!=='finished'&&!locked?`<button class="btn btn-sm btn-block" style="margin-bottom:10px" onclick="lockSeries('${s.id}')">🔒 Verrouiller maintenant</button>`:''}
    <div style="margin-bottom:10px">
      <label>Début de la série</label>
      <div style="display:flex;gap:8px;align-items:center">
        <input
          id="series-start-${sid}"
          type="datetime-local"
          value="${s.start_time ? new Date(new Date(s.start_time).getTime() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16) : ''}"
          style="margin-top:5px"
        >
        <button
          class="btn btn-sm"
          style="margin-top:5px"
          onclick="doUpdateSeriesStartTime('${s.id}','${sid}')"
        >
          💾
        </button>
      </div>
    </div>
    ${s.status==='finished'
      ? `<div class="admin-result-box" style="background:rgba(29,185,84,0.08);border:1px solid rgba(29,185,84,0.25)">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
            <span style="font-size:12px;color:var(--green);font-weight:700">🏆 Série terminée</span>
            <button class="btn btn-sm btn-danger" style="margin-left:auto;font-size:11px;padding:4px 10px" onclick="toggleCorrectSeries('${sid}')">✏️ Corriger</button>
          </div>
          <div id="series-result-display-${sid}">
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:800">${s.series_winner} en ${s.series_games}</div>
            <button class="btn btn-sm btn-block" style="margin-top:8px;font-size:11px;border-color:rgba(61,127,255,0.3);color:#6aa3ff" onclick="forceAdvanceToNextRound('${s.id}',document.getElementById('fw-${sid}').value)"><input type="hidden" id="fw-${sid}" value="${s.series_winner||''}">🔀 Forcer l'avancement au tour suivant</button>
          </div>
          <div id="series-result-edit-${sid}" style="display:none;margin-top:10px">
            <div class="grid2" style="gap:6px;margin-bottom:8px">
              <select id="res-w-${sid}" style="font-size:13px">
                <option value="">Vainqueur...</option>
                <option value="${s.team1}" ${s.series_winner===s.team1?'selected':''}>${s.team1}</option>
                <option value="${s.team2}" ${s.series_winner===s.team2?'selected':''}>${s.team2}</option>
              </select>
              <select id="res-g-${sid}" style="font-size:13px">
                <option value="">Matchs...</option>
                ${[4,5,6,7].map(n=>`<option value="${n}" ${Number(s.series_games)===n?'selected':''}>en ${n}</option>`).join('')}
              </select>
            </div>
            <button class="btn btn-primary btn-sm btn-block" onclick="doCorrectSeriesResult('${s.id}','${sid}')">✅ Enregistrer la correction</button>
          </div>
        </div>`
      : autoWinner
        ? `<div class="admin-result-box" style="background:rgba(29,185,84,0.08);border:1px solid rgba(29,185,84,0.25)">
            <div style="font-size:12px;color:var(--green);font-weight:700;margin-bottom:4px">🏆 Vainqueur détecté automatiquement</div>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:800;margin-bottom:10px">${autoWinner} en ${autoGames}</div>
            <button class="btn btn-primary btn-sm btn-block" onclick="setSeriesResult('${s.id}','${autoWinner}',${autoGames})">✅ Confirmer et clôturer la série</button>
          </div>`
        : `<div class="admin-result-box">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:8px">Résultat de la série</div>
            <div class="grid2" style="gap:6px;margin-bottom:8px">
              <select id="res-w-${sid}" style="font-size:13px">
                <option value="">Vainqueur...</option>
                <option value="${s.team1}">${s.team1}</option>
                <option value="${s.team2}">${s.team2}</option>
              </select>
              <select id="res-g-${sid}" style="font-size:13px">
                <option value="">Matchs...</option>
                ${[4,5,6,7].map(n=>`<option value="${n}">en ${n}</option>`).join('')}
              </select>
            </div>
            <button class="btn btn-primary btn-sm btn-block" onclick="doSetSeriesResult('${s.id}','${sid}')">✅ Valider le résultat</button>
          </div>`
    }

    <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px">
      Matchs — ${wins1}-${wins2}
    </div>
    ${games.map(g => {
      // Grey out games that can't happen (series already decided before this game)
      const finishedBefore = games.filter(x => x.status === 'finished' && x.game_number < g.game_number);
      let w1b = 0, w2b = 0;
      finishedBefore.forEach(x => { if(x.winner===s.team1) w1b++; else if(x.winner===s.team2) w2b++; });
      const unreachable = s.status !== 'finished' && g.status !== 'finished' && (w1b >= 4 || w2b >= 4);

      if (unreachable) return `<div class="game-row" style="opacity:0.3">
        <span style="min-width:62px;font-size:12px;color:var(--muted)">Match ${g.game_number}</span>
        <span style="flex:1;font-size:12px;color:var(--dim)">Non joué</span>
      </div>`;

      const gidSafe = g.id.replace(/-/g,'_');
      return `<div class="game-row">
        <span style="min-width:62px;font-size:12px;color:var(--muted)">Match ${g.game_number}</span>
        <span style="flex:1;font-size:11px;color:var(--muted)">${fmtDate(g.start_time)}</span>
        ${g.status==='finished'
          ? `<div style="display:flex;align-items:center;gap:6px">
               <span class="badge badge-green">🏆 ${g.winner}</span>
               <button class="btn btn-sm btn-danger" style="font-size:10px;padding:3px 8px" onclick="toggleCorrectGame('${gidSafe}')">✏️</button>
             </div>
             <div id="game-edit-${gidSafe}" style="display:none;margin-top:4px;display:none;gap:6px;align-items:center">
               <select id="gres-${gidSafe}" style="font-size:12px;padding:4px 8px;width:auto">
                 <option value="${s.team1}" ${g.winner===s.team1?'selected':''}>${s.team1}</option>
                 <option value="${s.team2}" ${g.winner===s.team2?'selected':''}>${s.team2}</option>
               </select>
               <button class="btn btn-sm btn-primary" style="padding:4px 10px;font-size:11px" onclick="doCorrectGameResult('${g.id}','${s.id}','${gidSafe}')">✓</button>
               <button class="btn btn-sm btn-ghost" style="padding:4px 8px;font-size:11px" onclick="toggleCorrectGame('${gidSafe}')">✕</button>
             </div>`
          : seriesOver
            ? `<span style="font-size:11px;color:var(--dim)">—</span>`
            : `<select id="gres-${gidSafe}" style="font-size:12px;padding:4px 8px;width:auto">
                <option value="">Résultat...</option>
                <option value="${s.team1}">${s.team1}</option>
                <option value="${s.team2}">${s.team2}</option>
              </select>
              <button class="btn btn-sm" style="padding:5px 10px" onclick="doSetGameResult('${g.id}','${s.id}','${gidSafe}')">✓</button>`
        }
      </div>`;
    }).join('')}

    <div style="margin-top:10px;display:flex;justify-content:flex-end">
      <button class="btn btn-sm btn-danger" onclick="deleteSeries('${s.id}')">🗑 Supprimer</button>
    </div>
  </div>`;
}

function toggleEditSeeds(sid) {
  const el = document.getElementById(`seed-edit-${sid}`);
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

async function doUpdateSeeds(seriesId, sid) {
  const seed1 = document.getElementById(`seed1-${sid}`)?.value;
  const seed2 = document.getElementById(`seed2-${sid}`)?.value;
  if (!seed1 || !seed2) return toast('Renseigne les deux seeds !');

  const s1 = Number(seed1), s2 = Number(seed2);

  // On met à jour uniquement les seeds (pour avantage terrain) sans toucher à l'ordre des équipes
  const series = state.series.find(s => s.id === seriesId);
  if (!series) return;

  const updatePayload = { team1_seed: s1, team2_seed: s2 };

  const { error } = await sb.from('series').update(updatePayload).eq('id', seriesId);
  if (error) return toast('❌ Erreur : ' + error.message);

  await loadSeries();
  render();
  toast('✅ Seeds mis à jour');
}

async function doUpdateBracketPos(seriesId, sid) {
  const val = document.getElementById(`bpos-${sid}`)?.value;
  const pos = val !== '' ? Number(val) : null;

  const { error } = await sb.from('series').update({ bracket_position: pos }).eq('id', seriesId);
  if (error) return toast('❌ Erreur : ' + error.message);

  await loadSeries();
  render();
  toast('✅ Position bracket mise à jour : ' + (pos ?? 'aucune'));
}

async function adminManualSync() {
  const btn = document.querySelector('[onclick="adminManualSync()"]');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ En cours…'; }

  _autoSyncLog = []; // reset log à chaque sync manuel
  let totalSynced = 0;
  for (const series of state.series) {
    // forceSync = true : vide le cache ESPN pour retenter même ce qui a déjà été cherché
    totalSynced += await syncSeriesResults(series, true);
  }

  _autoSyncLastRun = new Date();
  _autoSyncCount = totalSynced;
  _saveSyncState(_autoSyncLastRun.toISOString(), totalSynced, _autoSyncLog);

  if (totalSynced > 0) {
    computeLeaderboard();
    render();
    toast(`✅ ${totalSynced} résultat(s) synchronisé(s) depuis ESPN`);
  } else {
    toast('🔍 Aucun nouveau résultat trouvé sur ESPN');
  }

  _renderAdminSyncStatus();
  if (btn) { btn.disabled = false; btn.textContent = '🔄 Sync maintenant'; }
}

async function doAddSeries() {
  const t1=document.getElementById('a-t1').value.trim(),t2=document.getElementById('a-t2').value.trim();
  const round=document.getElementById('a-round').value,conf=document.getElementById('a-conf').value;
  const start=document.getElementById('a-start').value;
  if(!t1||!t2) return toast('Remplis les deux équipes !');
  await addSeries(t1,t2,round,conf,start?new Date(start).toISOString():null);
}
async function doSetSeriesResult(seriesId,sid) {
  const winner=document.getElementById(`res-w-${sid}`)?.value;
  const games=document.getElementById(`res-g-${sid}`)?.value;
  if(!winner||!games) return toast('Choisis le vainqueur et le nombre de matchs !');
  await setSeriesResult(seriesId,winner,Number(games));
}

function toggleCorrectSeries(sid) {
  const display = document.getElementById(`series-result-display-${sid}`);
  const edit = document.getElementById(`series-result-edit-${sid}`);
  if (!display || !edit) return;
  const isEditing = edit.style.display !== 'none';
  display.style.display = isEditing ? 'block' : 'none';
  edit.style.display = isEditing ? 'none' : 'block';
}

async function doCorrectSeriesResult(seriesId, sid) {
  const winner = document.getElementById(`res-w-${sid}`)?.value;
  const games = document.getElementById(`res-g-${sid}`)?.value;
  if (!winner || !games) return toast('Choisis le vainqueur et le nombre de matchs !');
  if (!confirm(`Corriger le résultat de la série en "${winner} en ${games}" ?`)) return;
  await setSeriesResult(seriesId, winner, Number(games));
}

function toggleCorrectGame(gidSafe) {
  const editDiv = document.getElementById(`game-edit-${gidSafe}`);
  if (!editDiv) return;
  editDiv.style.display = editDiv.style.display === 'none' ? 'flex' : 'none';
}

async function doCorrectGameResult(gameId, seriesId, gidSafe) {
  const winner = document.getElementById('gres-' + gidSafe)?.value;
  if (!winner) return toast('Choisis le vainqueur !');
  if (!confirm('Corriger le résultat de ce match en "' + winner + '" ?')) return;

  // 1. Mettre à jour le match
  const { error } = await sb.from('games').update({ winner, status: 'finished' }).eq('id', gameId);
  if (error) { console.error(error); return toast('Erreur mise à jour match'); }

  // 2. Recharger les matchs pour recalculer
  await loadSeries();

  const series = state.series.find(s => s.id === seriesId);
  if (!series) return;

  const allGames = state.games[seriesId] || [];
  const finishedGames = allGames.filter(g => g.status === 'finished');
  let wins1 = 0, wins2 = 0;
  finishedGames.forEach(g => {
    if (g.winner === series.team1) wins1++;
    else if (g.winner === series.team2) wins2++;
  });

  const newWinner = wins1 >= 4 ? series.team1 : wins2 >= 4 ? series.team2 : null;
  const newTotal  = newWinner ? wins1 + wins2 : null;

  if (newWinner) {
    // Une equipe a toujours (ou de nouveau) 4 victoires -> re-finir la serie
    const snapshotBefore = new Set(state.series.filter(s => s.status === 'finished').map(s => s.id));
    await sb.from('series').update({ series_winner: newWinner, series_games: newTotal, status: 'finished' }).eq('id', seriesId);
    try { await sb.rpc('recalculate_points', { p_series_id: seriesId }); } catch(e) { console.warn(e); }
    await loadSeries();
    await loadPredictions();
    computeLeaderboard();
    checkAndShowResultBanner(snapshotBefore);
    skipNextSeriesRealtime += 1;
    render();
    toast('Match corrige - serie mise a jour (' + newWinner + ' en ' + newTotal + ')');
  } else {
    // Plus personne n'a 4 victoires -> rouvrir la serie
    await sb.from('series').update({ series_winner: null, series_games: null, status: 'locked' }).eq('id', seriesId);
    try { await sb.rpc('recalculate_points', { p_series_id: seriesId }); } catch(e) { console.warn(e); }
    await loadSeries();
    await loadPredictions();
    computeLeaderboard();
    skipNextSeriesRealtime += 1;
    render();
    toast('Match corrige - serie repassee en cours (' + wins1 + '-' + wins2 + ')');
  }
}
async function doSetGameResult(gameId,seriesId,gidSafe) {
  const winner=document.getElementById(`gres-${gidSafe}`)?.value;
  if(!winner) return toast('Choisis le vainqueur !');
  await setGameResult(gameId,seriesId,winner);
}
async function doAddGame(seriesId,sid,gameNumber) {
  const t=document.getElementById(`gtime-${sid}`);
  const st=t?.value?new Date(t.value).toISOString():null;
  await addGame(seriesId,gameNumber,st);
}

async function doUpdateSeriesStartTime(seriesId, sid) {
  const input = document.getElementById(`series-start-${sid}`);
  const value = input?.value || '';
  const iso = value ? new Date(value).toISOString() : null;
  await updateSeriesStartTime(seriesId, iso);
}

function renderAdminSeries() {
  return `
    <div class="section-label">🤖 Sync automatique ESPN</div>
    <div class="card" style="margin-bottom:4px">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:600">Mise à jour automatique des résultats</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">
            Récupère les vainqueurs depuis ESPN · S'active à partir de <strong>12h45</strong> chaque jour
          </div>
          <div style="font-size:11px;margin-top:5px" id="admin-sync-status">
            <span style="color:var(--muted)">Jamais exécuté</span>
          </div>
        </div>
        <button class="btn btn-sm" onclick="adminManualSync()" style="flex-shrink:0">
          🔄 Sync maintenant
        </button>
      </div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);font-size:11px;color:var(--muted)">
        ${isAfterResultsTime()
          ? `✅ Il est ${new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})} — le sync automatique est actif`
          : `⏳ Il est ${new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})} — le sync automatique se déclenchera à 12h45 (anti-spoiler)`
        }
      </div>
    </div>
    <div class="section-label">Nouvelle série</div>
    <div class="card">
      <div class="grid2" style="margin-bottom:8px">
        <div><label>Équipe 1</label><input id="a-t1" placeholder="Boston Celtics" style="margin-top:5px"></div>
        <div><label>Équipe 2</label><input id="a-t2" placeholder="Miami Heat" style="margin-top:5px"></div>
      </div>

      <div class="grid2" style="margin-bottom:8px">
        <div><label>Tour</label>
          <select id="a-round" style="margin-top:5px">
            <option>Premier tour</option><option>Demi-finales</option>
            <option>Finales de conférence</option><option>Finales NBA</option>
          </select>
        </div>
        <div><label>Conférence</label>
          <select id="a-conf" style="margin-top:5px">
            <option>Est</option><option>Ouest</option><option>—</option>
          </select>
        </div>
      </div>
      <div style="margin-bottom:12px"><label>Début (verrouillage auto)</label><input id="a-start" type="datetime-local" style="margin-top:5px"></div>
      <button class="btn btn-primary btn-block" onclick="doAddSeries()">Ajouter la série</button>
    </div>
    <div class="section-label">Séries en cours</div>
    ${!state.series.length?`<div class="empty">Aucune série</div>`:[...state.series].filter(s => s.team1 !== 'À déterminer' || s.team2 !== 'À déterminer').sort((a,b)=>{const O=['Premier tour','Demi-finales','Finales de conférence','Finales NBA'];return O.indexOf(a.round)-O.indexOf(b.round);}).map(s=>renderAdminCard(s)).join('')}`;
}

function renderAdminSettings() {
  const g = v => state.settings[v] ?? '?';

  return `
    <div class="section-label">Barème des points</div>

    ${[
      ['Premier tour', 'premier_tour'],
      ['Demi-finales', 'demi_finales'],
      ['Finales de conférence', 'finales_conference'],
      ['Finales NBA', 'finales_nba']
    ].map(([label, key]) => `
      <div class="card">
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:800;margin-bottom:12px;text-transform:uppercase">
          ${label}
        </div>

        <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="flex:1">
            <div style="font-size:14px;font-weight:600">Vainqueur d'un match</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">Bon pronostic sur un match individuel</div>
          </div>
          <input id="s-pts-game-${key}" type="number" min="0" value="${g(`points_match_winner_${key}`) !== '?' ? g(`points_match_winner_${key}`) : 2}" style="width:70px;text-align:center">
        </div>

        <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="flex:1">
            <div style="font-size:14px;font-weight:600">Vainqueur de la série</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">Bonne équipe, peu importe le score</div>
          </div>
          <input id="s-pts-series-${key}" type="number" min="0" value="${g(`points_series_winner_${key}`) !== '?' ? g(`points_series_winner_${key}`) : 3}" style="width:70px;text-align:center">
        </div>

        <div style="display:flex;align-items:center;gap:10px;padding:10px 0">
          <div style="flex:1">
            <div style="font-size:14px;font-weight:600">Score exact de la série</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">Bon vainqueur ET bon nombre de matchs</div>
          </div>
          <input id="s-pts-exact-${key}" type="number" min="0" value="${g(`points_series_exact_${key}`) !== '?' ? g(`points_series_exact_${key}`) : 5}" style="width:70px;text-align:center">
        </div>
      </div>
    `).join('')}

    <button class="btn btn-primary btn-block" style="margin:0 12px 10px" onclick="doSaveSettings()">💾 Sauvegarder</button>

    <div class="section-label">🏆 Champion NBA</div>
    <div class="card">
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:600">Champion officiel</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Équipe qui a réellement remporté le titre</div>
        </div>
        <input id="s-actual-champion" type="text" value="${g('actual_champion')}" style="width:140px;text-align:center">
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points Champion Premier tour</div></div>
        <input id="s-champ-r1" type="number" min="0" value="${g('points_champion_premier_tour') !== '?' ? g('points_champion_premier_tour') : 1}" style="width:70px;text-align:center">
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points Champion Demi-finales</div></div>
        <input id="s-champ-sf" type="number" min="0" value="${g('points_champion_demi_finales') !== '?' ? g('points_champion_demi_finales') : 2}" style="width:70px;text-align:center">
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points Champion Finales de conf</div></div>
        <input id="s-champ-cf" type="number" min="0" value="${g('points_champion_finales_conference') !== '?' ? g('points_champion_finales_conference') : 4}" style="width:70px;text-align:center">
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points Champion Finales NBA</div></div>
        <input id="s-champ-fn" type="number" min="0" value="${g('points_champion_finales_nba') !== '?' ? g('points_champion_finales_nba') : 8}" style="width:70px;text-align:center">
      </div>
      <button class="btn btn-primary btn-block" style="margin-top:12px" onclick="doSaveSettings()">💾 Sauvegarder</button>
    </div>

    <div class="section-label">👑 MVP Playoffs</div>
    <div class="card">
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:600">MVP officiel</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Nom du joueur qui a réellement été MVP</div>
        </div>
        <input id="s-actual-mvp" type="text" value="${g('actual_mvp')}" style="width:140px;text-align:center">
      </div>

      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points MVP Premier tour</div></div>
        <input id="s-mvp-r1" type="number" min="0" value="${g('points_mvp_premier_tour')}" style="width:70px;text-align:center">
      </div>

      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points MVP Demi-finales</div></div>
        <input id="s-mvp-sf" type="number" min="0" value="${g('points_mvp_demi_finales')}" style="width:70px;text-align:center">
      </div>

      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points MVP Finales de conf</div></div>
        <input id="s-mvp-cf" type="number" min="0" value="${g('points_mvp_finales_conference')}" style="width:70px;text-align:center">
      </div>

      <div style="display:flex;align-items:center;gap:10px;padding:10px 0">
        <div style="flex:1"><div style="font-size:14px;font-weight:600">Points MVP Finales NBA</div></div>
        <input id="s-mvp-fn" type="number" min="0" value="${g('points_mvp_finales_nba')}" style="width:70px;text-align:center">
      </div>

      <button class="btn btn-primary btn-block" style="margin-top:12px" onclick="doSaveSettings()">💾 Sauvegarder</button>
    </div>

    <div class="section-label">Sécurité</div>
    <div class="card">
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:600">Code administrateur</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Requis pour accéder à cet onglet</div>
        </div>
        <input id="s-admin-code" type="password" placeholder="${g('admin_password') ? '••••••••' : 'Définir un code'}" style="width:120px;text-align:center">
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:600">Code de création de league</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Requis pour créer une nouvelle league · laisse vide pour désactiver la création</div>
        </div>
        <input id="s-league-create-code" type="password" placeholder="${g('league_create_code') ? '••••••••' : 'Aucun code (création libre)'}" style="width:120px;text-align:center">
      </div>
      <button class="btn btn-primary btn-block" style="margin-top:12px" onclick="doSaveSettings()">💾 Sauvegarder</button>
    </div>

    <div class="section-label">Gérer les joueurs</div>
    <div class="card">
      ${!state.players.length ? `<div class="empty" style="padding:12px">Aucun joueur inscrit.</div>` :
        state.players.map(p => `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
            ${avatarImg(p, '34px')}
            <span style="flex:1;font-size:14px;font-weight:600">${p.name}</span>
            <button class="btn btn-sm" onclick="adminResetPin('${p.id}','${p.name}')">🔁 Remettre à zéro</button>
            <button class="btn btn-sm btn-danger" onclick="adminDeletePlayer('${p.id}','${p.name}')">🗑</button>
          </div>
        `).join('')}
    </div>
  `;
}

async function doSaveSettings() {
  const updates = {};

  // ── Barème par round ──
  ['premier_tour', 'demi_finales', 'finales_conference', 'finales_nba'].forEach(key => {
    const pg = document.getElementById(`s-pts-game-${key}`);
    const ps = document.getElementById(`s-pts-series-${key}`);
    const pe = document.getElementById(`s-pts-exact-${key}`);

    if (pg) updates[`points_match_winner_${key}`] = parseInt(pg.value);
    if (ps) updates[`points_series_winner_${key}`] = parseInt(ps.value);
    if (pe) updates[`points_series_exact_${key}`] = parseInt(pe.value);
  });

  // ── MVP ──
  const am  = document.getElementById('s-actual-mvp');
  const mr1 = document.getElementById('s-mvp-r1');
  const msf = document.getElementById('s-mvp-sf');
  const mcf = document.getElementById('s-mvp-cf');
  const mfn = document.getElementById('s-mvp-fn');
  const ac  = document.getElementById('s-admin-code');

  const ac2 = document.getElementById('s-actual-champion');
  const cr1 = document.getElementById('s-champ-r1');
  const csf = document.getElementById('s-champ-sf');
  const ccf = document.getElementById('s-champ-cf');
  const cfn = document.getElementById('s-champ-fn');
  if (ac2) updates['actual_champion'] = ac2.value;
  if (cr1) updates['points_champion_premier_tour'] = parseInt(cr1.value);
  if (csf) updates['points_champion_demi_finales'] = parseInt(csf.value);
  if (ccf) updates['points_champion_finales_conference'] = parseInt(ccf.value);
  if (cfn) updates['points_champion_finales_nba'] = parseInt(cfn.value);

  if (am)  updates['actual_mvp'] = am.value;
  if (mr1) updates['points_mvp_premier_tour'] = parseInt(mr1.value);
  if (msf) updates['points_mvp_demi_finales'] = parseInt(msf.value);
  if (mcf) updates['points_mvp_finales_conference'] = parseInt(mcf.value);
  if (mfn) updates['points_mvp_finales_nba'] = parseInt(mfn.value);
  if (ac && ac.value.trim())  updates['admin_password'] = '$sha256$' + await sha256(ac.value.trim());
  const lcc = document.getElementById('s-league-create-code');
  if (lcc && lcc.value.trim()) updates['league_create_code'] = '$sha256$' + await sha256(lcc.value.trim());
  else if (lcc && lcc.value.trim() === '') updates['league_create_code'] = '';

  await saveSettings(updates);
}



