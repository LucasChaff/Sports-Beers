// ══════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════
async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
function toast(msg, ms=2800) {
  const el=document.getElementById('toast');
  if(!el)return; el.textContent=msg; el.classList.add('show');
  clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('show'),ms);
}
function avatarColor(name) {
  const c=['#e8422a','#3d7fff','#1db954','#a855f7','#f59e0b','#ef4444','#06b6d4','#ec4899'];
  let h=0; for(let ch of name) h=(h*31+ch.charCodeAt(0))%c.length; return c[h];
}
function initials(name) { return name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2); }

// Rendu avatar : photo si dispo, sinon initiales colorées
// size : taille CSS (ex: '36px'), extraStyle : styles inline supplémentaires
function avatarImg(player, size='36px', extraStyle='') {
  const s = `width:${size};height:${size};border-radius:50%;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;${extraStyle}`;
  if (player?.avatar_url) {
    return `<div style="${s}background:${player.avatar_color}22"><img src="${player.avatar_url}" style="width:100%;height:100%;object-fit:cover" onerror="this.parentElement.innerHTML='<span style=\'font-family:Barlow Condensed,sans-serif;font-size:calc(${size} * 0.38);font-weight:800;\'>${initials(player.name)}</span>';this.parentElement.style.background=\'${player.avatar_color}22\';this.parentElement.style.color=\'${player.avatar_color}\'"></div>`;
  }
  const fs = `calc(${size} * 0.38)`;
  return `<div style="${s}background:${player.avatar_color}22;color:${player.avatar_color};font-family:'Barlow Condensed',sans-serif;font-size:${fs};font-weight:800;">${initials(player.name)}</div>`;
}
function fmtDate(iso) {
  if(!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
}
function isLocked(s) {
  if(s.status==='locked'||s.status==='finished') return true;
  if(s.start_time) return new Date()>=new Date(s.start_time);
  // Auto-lock if at least one game has been played
  const seriesGames = state.games[s.id] || [];
  if(seriesGames.some(g => g.status === 'finished')) return true;
  return false;
}
function isGameLocked(g) {
  if(g.status==='locked'||g.status==='finished') return true;
  if(g.start_time) return new Date()>=new Date(g.start_time);
  return false;
}

function isEditingSeries(seriesId) {
  return !!editMode[seriesId];
}

function startEditingSeries(seriesId) {
  editMode[seriesId] = true;
  render();
}

function stopEditingSeries(seriesId) {
  delete editMode[seriesId];
}

function getPred(playerId, seriesId) { return state.predictions.find(p=>p.player_id===playerId&&p.series_id===seriesId); }
function myPred(seriesId) { return state.currentPlayer ? getPred(state.currentPlayer.id, seriesId) : null; }
function allPreds(seriesId) { return state.predictions.filter(p=>p.series_id===seriesId); }
function getPlayer(id) { return state.players.find(p=>p.id===id); }
function isLockedSeriesForMyPick(s) {
  if (s.status === 'locked' || s.status === 'finished') return true;
  if (s.start_time) return new Date() >= new Date(s.start_time);
  // Auto-lock if at least one game has been played
  const seriesGames = state.games[s.id] || [];
  if (seriesGames.some(g => g.status === 'finished')) return true;
  return false;
}

// ══════════════════════════════════════════════════
// CHAMPION PREDICTION LOGIC
// ══════════════════════════════════════════════════
function getChampionPredForRound(playerId, round) {
  return state.championPredictions.find(
    p => p.player_id === playerId && p.playoff_round === round
  );
}

function myChampionPred(round) {
  if (!state.currentPlayer) return null;
  return getChampionPredForRound(state.currentPlayer.id, round);
}

function isChampionLocked(round) {
  const seriesOfRound = state.series.filter(s => s.round === round);
  if (!seriesOfRound.length) return false;

  // Si au moins une série du round est verrouillée/terminée manuellement
  if (seriesOfRound.some(s => s.status === 'locked' || s.status === 'finished')) return true;

  // Si au moins un match du round a été validé
  const hasValidatedGame = seriesOfRound.some(s => {
    const seriesGames = state.games[s.id] || [];
    return seriesGames.some(g => g.status === 'finished');
  });
  if (hasValidatedGame) return true;

  // Verrouillage automatique à la date de début
  const earliestStart = seriesOfRound.map(s => s.start_time).filter(Boolean).sort()[0];
  if (!earliestStart) return false;
  return new Date() >= new Date(earliestStart);
}

// Get all teams still alive at a given round (appeared in that round or later)
function getTeamsForRound(round) {
  const roundOrder = ['Premier tour', 'Demi-finales', 'Finales de conférence', 'Finales NBA'];
  const idx = roundOrder.indexOf(round);
  // All teams in series from this round onwards
  const teams = new Set();
  state.series
    .filter(s => roundOrder.indexOf(s.round) >= idx)
    .forEach(s => {
      if (s.team1 && s.team1 !== 'À déterminer') teams.add(s.team1);
      if (s.team2 && s.team2 !== 'À déterminer') teams.add(s.team2);
    });
  return [...teams].sort();
}

async function saveChampionPrediction(round, predictedChampion) {
  if (!state.currentPlayer) return false;
  if (isChampionLocked(round)) {
    toast('🔒 Trop tard ! Le round a commencé.');
    return false;
  }
  const existing = myChampionPred(round);
  const payload = {
    player_id: state.currentPlayer.id,
    playoff_round: round,
    predicted_champion: predictedChampion,
    updated_at: new Date().toISOString()
  };
  let error;
  if (existing) {
    ({ error } = await sb.from('champion_predictions').update(payload).eq('id', existing.id));
  } else {
    ({ error } = await sb.from('champion_predictions').insert(payload));
  }
  if (error) {
    console.error(error);
    toast('❌ Erreur sauvegarde Champion');
    return false;
  }
  await loadChampionPredictions();
  computeLeaderboard();
  toast('🏆 Pronostic Champion enregistré');
  render();
  return true;
}

let championPickerRound = null;

function openChampionPicker(round) {
  championPickerRound = round;
  const existing = document.getElementById('champion-overlay');
  if (existing) existing.remove();

  const pred = myChampionPred(round);
  const existingTeam = pred?.predicted_champion || '';
  const teams = getTeamsForRound(round);

  const teamsHTML = teams.map(team => {
    const logo = teamLogo(team);
    const selected = existingTeam === team;
    return `<div class="mvp-card ${selected ? 'selected' : ''}" id="champ-card-${team.replace(/\s+/g,'_')}"
        onclick="pickChampionDirect(event,'${round}','${team.replace(/'/g,"\'")}')">
      <div class="mvp-card-photo" style="border-radius:8px;overflow:hidden;background:rgba(255,255,255,0.06)">
        ${logo
          ? `<img src="${logo}" alt="${team}" style="width:100%;height:100%;object-fit:contain;padding:4px" onerror="this.parentElement.innerHTML='<div style=\'width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:20px;\'>🏀</div>'">`
          : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:20px">🏀</div>`}
      </div>
      <div class="mvp-card-name" style="font-size:11px">${team}</div>
    </div>`;
  }).join('');

  const html = `
    <div class="mvp-overlay" id="champion-overlay" onclick="handleChampionOverlayClick(event)">
      <div class="mvp-sheet" onclick="event.stopPropagation()">
        <div class="mvp-sheet-handle"></div>
        <div class="mvp-sheet-title">🏆 Pronostic Champion</div>
        <div class="mvp-sheet-sub">${round} — Quelle équipe va gagner le titre ?</div>
        ${teams.length
          ? `<div class="mvp-grid" id="champion-grid">${teamsHTML}</div>`
          : `<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">Aucune équipe disponible pour ce round.</div>`}
        <button class="btn btn-ghost btn-sm btn-block" onclick="closeChampionPicker()" style="margin-top:6px">Annuler</button>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
}

function closeChampionPicker() {
  const el = document.getElementById('champion-overlay');
  if (el) el.remove();
}

async function pickChampionDirect(e, round, team) {
  e.stopPropagation();
  document.querySelectorAll('#champion-grid .mvp-card').forEach(el => el.classList.remove('selected'));
  const safeId = 'champ-card-' + team.replace(/\s+/g,'_');
  document.getElementById(safeId)?.classList.add('selected');
  closeChampionPicker();
  await saveChampionPrediction(round, team);
}

function handleChampionOverlayClick(e) {
  if (e.target.id === 'champion-overlay') closeChampionPicker();
}

function getMvpPredForRound(playerId, playoffRound) {
  return state.mvpPredictions.find(
    p => p.player_id === playerId && p.playoff_round === playoffRound
  );
}

function myMvpPred(playoffRound) {
  if (!state.currentPlayer) return null;
  return getMvpPredForRound(state.currentPlayer.id, playoffRound);
}

async function saveMvpPrediction(playoffRound, predictedMvp) {

  if (!state.currentPlayer) return false;
  if (isMvpLocked(playoffRound)) {
    toast('🔒 Trop tard ! Le round a commencé.');
    return false;
  }
  const existing = myMvpPred(playoffRound);

  const payload = {
    player_id: state.currentPlayer.id,
    playoff_round: playoffRound,
    predicted_mvp: predictedMvp,
    updated_at: new Date().toISOString()
  };

  let error;

  if (existing) {
    ({ error } = await sb
      .from('mvp_predictions')
      .update(payload)
      .eq('id', existing.id));
  } else {
    ({ error } = await sb
      .from('mvp_predictions')
      .insert(payload));
  }

  if (error) {
    console.error(error);
    toast('❌ Erreur sauvegarde MVP');
    return false;
  }

  await loadMvpPredictions();
  computeLeaderboard();
  toast('✅ Pronostic MVP enregistré');
  render();
  return true;
}

async function promptMvpPrediction(round) {
  const current = myMvpPred(round);
  const value = prompt(
    `Pronostic MVP - ${round}`,
    current?.predicted_mvp || ''
  );

  if (!value || !value.trim()) return;
  await saveMvpPrediction(round, value.trim());
}

function isMvpLocked(round) {
  const seriesOfRound = state.series.filter(s => s.round === round);

  // Si aucune série dans ce round, pas verrouillé
  if (!seriesOfRound.length) return false;

  // Sécurité 1 : si au moins une série du round est verrouillée/terminée manuellement
  if (seriesOfRound.some(s => s.status === 'locked' || s.status === 'finished')) return true;

  // Sécurité 2 : si au moins un match du round a été validé
  const hasValidatedGame = seriesOfRound.some(s => {
    const seriesGames = state.games[s.id] || [];
    return seriesGames.some(g => g.status === 'finished');
  });
  if (hasValidatedGame) return true;

  // Sécurité 3 : verrouillage automatique à la date de début
  const earliestStart = seriesOfRound
    .map(s => s.start_time)
    .filter(Boolean)
    .sort()[0];

  if (!earliestStart) return false;

  return new Date() >= new Date(earliestStart);
}

function getRoundPoints(round) {
  const map = {
    'Premier tour': {
      match: Number(state.settings['points_match_winner_premier_tour'] ?? 2),
      series: Number(state.settings['points_series_winner_premier_tour'] ?? 3),
      exact: Number(state.settings['points_series_exact_premier_tour'] ?? 5),
    },
    'Demi-finales': {
      match: Number(state.settings['points_match_winner_demi_finales'] ?? 2),
      series: Number(state.settings['points_series_winner_demi_finales'] ?? 3),
      exact: Number(state.settings['points_series_exact_demi_finales'] ?? 5),
    },
    'Finales de conférence': {
      match: Number(state.settings['points_match_winner_finales_conference'] ?? 2),
      series: Number(state.settings['points_series_winner_finales_conference'] ?? 3),
      exact: Number(state.settings['points_series_exact_finales_conference'] ?? 5),
    },
    'Finales NBA': {
      match: Number(state.settings['points_match_winner_finales_nba'] ?? 2),
      series: Number(state.settings['points_series_winner_finales_nba'] ?? 3),
      exact: Number(state.settings['points_series_exact_finales_nba'] ?? 5),
    }
  };

  return map[round] || { match: 2, series: 3, exact: 5 };
}

