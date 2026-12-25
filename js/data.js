// ══════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════
// ── SHA-256 (Web Crypto API) ──
async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

async function init() {
  const saved = localStorage.getItem('nba26_player');
  if (saved) try { state.currentPlayer = JSON.parse(saved); } catch(e){}
  await loadAll();
  // Charger le statut push UNE FOIS avant le premier render → plus de flash
  state.pushStatus = await getPushStatus();
  subscribeRealtime();
  state.loading = false;
  initFinishedSeriesCache();
  restoreActiveLeague();
  startCountdownTicker();
  if (!state.currentPlayer) {
    state.showOnboarding = true;
    state.onboardLogin = state.players.length > 0;
  } else {
    // Re-validate player still exists
    const still = state.players.find(p => p.id === state.currentPlayer.id);
    if (!still) { state.currentPlayer=null; state.showOnboarding=true; state.onboardLogin=state.players.length>0; }
    else state.currentPlayer = still; // refresh data
  }
  render();
  // Lancer la synchronisation automatique des résultats ESPN
  // On ne sync PAS au refresh — scheduleAutoSync gère le timing toutes les heures
  setTimeout(() => {
    _renderAdminSyncStatus(); // affiche juste la dernière info sauvegardée
    scheduleAutoSync();
  }, 3000);
  // Démarrer le polling des scores live (après 5s)
  setTimeout(refreshLiveScores, 5000);
}

async function loadAll() {
  await Promise.all([
    loadSettings(),
    loadSeries(),
    loadPlayers(),
    loadPredictions(),
    loadMvpPredictions(),
    loadChampionPredictions(),
    loadDoubleDowns(),
    loadLeagues(),
    loadTeamSeeds(),
  ]);
  computeLeaderboard();
}

async function loadTeamSeeds() {
  const { data } = await sb.from('team_seeds').select('*');
  state.teamSeeds = {};
  (data || []).forEach(t => { state.teamSeeds[t.name] = t.playoff_seed; });
}

// Retourne le seed playoff d'une équipe (depuis la table team_seeds)
// Fallback sur team1_seed/team2_seed de la série si pas trouvé
function getTeamSeed(teamName, series, position) {
  if (state.teamSeeds[teamName] != null) return state.teamSeeds[teamName];
  if (position === 1) return series?.team1_seed ?? null;
  if (position === 2) return series?.team2_seed ?? null;
  return null;
}

async function loadSettings() {
  state.settings = {};
  const { data, error } = await sb.from('settings').select('*');

  if (error) {
    console.error(error);
    return;
  }

  (data || []).forEach(r => {
    try {
      state.settings[r.key] = JSON.parse(r.value);
    } catch {
      state.settings[r.key] = r.value;
    }
  });
}
async function loadSeries() {
  const {data} = await sb.from('series').select('*').order('created_at',{ascending:true});
  state.series = data||[];
  const {data:games} = await sb.from('games').select('*').order('game_number');
  state.games = {};
  (games||[]).forEach(g=>{ if(!state.games[g.series_id]) state.games[g.series_id]=[]; state.games[g.series_id].push(g); });
}
async function loadPlayers() {
  const {data} = await sb.from('players').select('*').order('created_at');
  state.players = data||[];
}
async function loadPredictions() {
  const {data} = await sb.from('predictions').select('*');
  state.predictions = data||[];
}

async function loadMvpPredictions() {
  const { data } = await sb
    .from('mvp_predictions')
    .select('*')
    .order('updated_at', { ascending: false });

  state.mvpPredictions = data || [];
}

async function loadChampionPredictions() {
  const { data } = await sb
    .from('champion_predictions')
    .select('*')
    .order('updated_at', { ascending: false });
  state.championPredictions = data || [];
}

async function loadDoubleDowns() {
  const { data } = await sb.from('double_down').select('*');
  state.doubleDowns = data || [];
}

async function loadLeagues() {
  if (!state.currentPlayer) {
    state.leagues = [];
    state.leagueMembers = [];
    return;
  }

  // 1. Récupérer uniquement les memberships du joueur courant
  const { data: myMemberships } = await sb
    .from('league_members')
    .select('*')
    .eq('player_id', state.currentPlayer.id);

  const myLeagueIds = (myMemberships || []).map(m => m.league_id);

  if (!myLeagueIds.length) {
    state.leagues = [];
    state.leagueMembers = [];
    return;
  }

  // 2. Charger uniquement ces leagues
  const { data: leagues } = await sb
    .from('leagues')
    .select('*')
    .in('id', myLeagueIds)
    .order('created_at', { ascending: true });

  state.leagues = leagues || [];

  // 3. Charger tous les membres de CES leagues seulement (pour afficher les compteurs)
  const { data: members } = await sb
    .from('league_members')
    .select('*')
    .in('league_id', myLeagueIds);

  state.leagueMembers = members || [];
}

// ── Restore active league from localStorage ──
function restoreActiveLeague() {
  const saved = localStorage.getItem('nba26_active_league');
  if (saved && state.leagues.find(l => l.id === saved)) {
    state.activeLeagueId = saved;
  } else {
    state.activeLeagueId = null;
  }
}

function setActiveLeague(leagueId) {
  state.activeLeagueId = leagueId;
  _lbExpanded = false; // toujours repartir en vue compacte au changement de vue
  if (leagueId) {
    localStorage.setItem('nba26_active_league', leagueId);
  } else {
    localStorage.removeItem('nba26_active_league');
  }
  render();
}

// ── Get the leaderboard filtered by current active league ──
function getFilteredLeaderboard() {
  if (!state.activeLeagueId) return state.leaderboard;
  const memberIds = new Set(
    state.leagueMembers
      .filter(m => m.league_id === state.activeLeagueId)
      .map(m => m.player_id)
  );
  return state.leaderboard.filter(p => memberIds.has(p.id));
}

// ── Get leagues the current player is a member of ──
function myLeagues() {
  if (!state.currentPlayer) return [];
  const myMemberLeagueIds = new Set(
    state.leagueMembers
      .filter(m => m.player_id === state.currentPlayer.id)
      .map(m => m.league_id)
  );
  return state.leagues.filter(l => myMemberLeagueIds.has(l.id));
}

// ── League members count ──
function leagueMemberCount(leagueId) {
  return state.leagueMembers.filter(m => m.league_id === leagueId).length;
}

// ── Is current player member of league ──
function isLeagueMember(leagueId) {
  if (!state.currentPlayer) return false;
  return state.leagueMembers.some(m => m.league_id === leagueId && m.player_id === state.currentPlayer.id);
}

// ── Create a league ──
async function createLeague(name) {
  if (!state.currentPlayer) return;
  // Generate a fun invite code
  const words = ['Lakers', 'Bulls', 'Heat', 'Spurs', 'Celts', 'Mavs', 'Nets', 'Suns', 'Kings', 'Bucks'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(10 + Math.random() * 90);
  const code = word + num;

  const { data, error } = await sb.from('leagues').insert({
    name: name.trim(),
    code,
    created_by: state.currentPlayer.id,
  }).select().single();

  if (error) {
    toast('❌ Erreur création league : ' + error.message);
    return;
  }

  // Auto-join as member
  await sb.from('league_members').insert({
    league_id: data.id,
    player_id: state.currentPlayer.id,
  });

  await loadLeagues();
  setActiveLeague(data.id);
  toast('🏀 League "' + data.name + '" créée ! Code : ' + data.code);
}

// ── Join a league by code ──
async function joinLeague(code) {
  if (!state.currentPlayer) return;

  // Chercher la league directement en base (state.leagues ne contient que nos leagues)
  const { data: results } = await sb
    .from('leagues')
    .select('*')
    .ilike('code', code.trim());

  const league = results?.[0];

  if (!league) {
    toast('❌ Code invalide. Vérifie le code d\'invitation.');
    return;
  }
  if (isLeagueMember(league.id)) {
    toast('Tu es déjà dans cette league !');
    setActiveLeague(league.id);
    return;
  }
  // Vérifier la limite de 50 joueurs
  const { count: memberCount } = await sb.from('league_members')
    .select('*', { count: 'exact', head: true })
    .eq('league_id', league.id);
  if (memberCount >= 50) {
    toast('❌ Cette league est complète (50 joueurs max).');
    return;
  }
  const { error } = await sb.from('league_members').insert({
    league_id: league.id,
    player_id: state.currentPlayer.id,
  });
  if (error) {
    toast('❌ Erreur : ' + error.message);
    return;
  }
  await loadLeagues();
  setActiveLeague(league.id);
  toast('✅ Tu as rejoint "' + league.name + '" !');
}

// ── Leave a league ──
async function leaveLeague(leagueId) {
  if (!state.currentPlayer) return;
  if (!confirm('Quitter cette league ?')) return;
  await sb.from('league_members').delete()
    .eq('league_id', leagueId)
    .eq('player_id', state.currentPlayer.id);
  // Si la league est désormais vide, la supprimer proprement
  const { count } = await sb.from('league_members')
    .select('*', { count: 'exact', head: true })
    .eq('league_id', leagueId);
  if (count === 0) {
    await sb.from('leagues').delete().eq('id', leagueId);
  }
  await loadLeagues();
  if (state.activeLeagueId === leagueId) setActiveLeague(null);
  else render();
  toast('👋 League quittée');
}

// ── Open leagues panel ──
function openLeaguesPanel() {
  const existing = document.getElementById('league-overlay');
  if (existing) existing.remove();
  document.body.insertAdjacentHTML('beforeend', renderLeaguesPanel());
}
function closeLeaguesPanel() {
  const el = document.getElementById('league-overlay');
  if (el) el.remove();
}

function renderLeaguesPanel() {
  const myL = myLeagues();
  const cp = state.currentPlayer;

  const myLeaguesHTML = myL.length ? myL.map(l => {
    const count = leagueMemberCount(l.id);
    const isActive = state.activeLeagueId === l.id;
    const isOwner = l.created_by === cp?.id;
    return `
      <div class="league-card ${isActive ? 'active-card' : ''}" onclick="setActiveLeague('${l.id}');closeLeaguesPanel()">
        <div class="league-card-icon">🏀</div>
        <div style="flex:1;min-width:0">
          <div class="league-card-name">${l.name}</div>
          <div class="league-card-sub">${count}/50 joueur${count > 1 ? 's' : ''}${isOwner ? ' · créateur' : ''}${count >= 50 ? ' · <span style="color:var(--amber)">Complète</span>' : ''}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px">
          <div class="league-card-code">${l.code}</div>
          <button class="btn btn-sm btn-ghost btn-danger" style="font-size:10px;padding:3px 8px"
            onclick="event.stopPropagation();leaveLeague('${l.id}')">Quitter</button>
        </div>
      </div>`;
  }).join('') : `<div style="padding:16px;font-size:13px;color:var(--muted);text-align:center">
    Tu n'es dans aucune league.<br>Crée-en une ou rejoins celle d'un ami !
  </div>`;

  return `
    <div class="league-overlay" id="league-overlay" onclick="handleLeagueOverlayClick(event)">
      <div class="league-sheet" onclick="event.stopPropagation()">
        <div class="league-sheet-handle"></div>
        <div class="league-sheet-header">
          <div class="league-sheet-title">🏀 <em>Leagues</em></div>
          <div class="league-sheet-sub">Joue entre amis avec un classement privé</div>
        </div>

        <!-- My leagues -->
        <div class="league-form-section">
          <div class="league-form-section-title">Mes leagues</div>
        </div>
        ${myLeaguesHTML}

        <!-- Create -->
        <div class="league-form-section" style="margin-top:16px">
          <div class="league-form-section-title">Créer une league</div>
          <div style="display:flex;gap:8px">
            <input id="league-create-name" placeholder="Nom de ta league (ex: Famille)" maxlength="30" style="flex:1"
              onkeydown="if(event.key==='Enter')doCreateLeague()">
            <button class="btn btn-primary" onclick="doCreateLeague()" style="white-space:nowrap">Créer</button>
          </div>
          <input id="league-create-secret" placeholder="🔑 Code de création" maxlength="40"
            style="margin-top:8px;letter-spacing:0.05em;font-family:'DM Mono',monospace"
            onkeydown="if(event.key==='Enter')doCreateLeague()">
          <div style="font-size:11px;color:var(--muted);margin-top:5px">
            Un code est requis pour créer une league — demande-le à l'admin
          </div>
        </div>

        <!-- Join -->
        <div class="league-form-section" style="margin-top:16px">
          <div class="league-form-section-title">Rejoindre avec un code</div>
          <div style="display:flex;gap:8px">
            <input id="league-join-code" placeholder="Ex: Lakers42" maxlength="20"
              style="flex:1;letter-spacing:0.05em;font-family:'DM Mono',monospace"
              onkeydown="if(event.key==='Enter')doJoinLeague()">
            <button class="btn btn-primary" onclick="doJoinLeague()" style="white-space:nowrap">Rejoindre</button>
          </div>
          <div style="font-size:11px;color:var(--muted);margin-top:6px">
            Demande le code à l'ami qui a créé la league
          </div>
        </div>

        <div style="padding:16px 16px 0">
          <button class="btn btn-ghost btn-block" onclick="closeLeaguesPanel()">Fermer</button>
        </div>
      </div>
    </div>`;
}

function handleLeagueOverlayClick(e) {
  if (e.target.id === 'league-overlay') closeLeaguesPanel();
}

async function doCreateLeague() {
  const name = document.getElementById('league-create-name')?.value.trim();
  if (!name) return toast('Entre un nom pour ta league !');

  const requiredCode = (state.settings['league_create_code'] ?? '').trim();
  if (requiredCode) {
    const entered = (document.getElementById('league-create-secret')?.value ?? '').trim();
    const enteredHash = await sha256(entered);
    const match = requiredCode.startsWith('$sha256$')
      ? requiredCode === '$sha256$' + enteredHash
      : entered.toLowerCase() === requiredCode.toLowerCase(); // rétrocompat si pas encore hashé
    if (!match) {
      return toast('❌ Code de création incorrect');
    }
  }

  closeLeaguesPanel();
  await createLeague(name);
}

async function doJoinLeague() {
  const code = document.getElementById('league-join-code')?.value.trim();
  if (!code) return toast('Entre le code d\'invitation !');
  closeLeaguesPanel();
  await joinLeague(code);
}

