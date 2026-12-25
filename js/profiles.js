// ══════════════════════════════════════════════════
// PLAYER PROFILE SHEET
// ══════════════════════════════════════════════════
function openPlayerProfile(playerId) {
  const existing = document.getElementById('profile-overlay');
  if (existing) existing.remove();

  const player = getPlayer(playerId);
  if (!player) return;

  const lbEntry = state.leaderboard.find(p => p.id === playerId) || {};
  const playerPreds = state.predictions.filter(p => p.player_id === playerId);
  const mvpPreds = state.mvpPredictions.filter(p => p.player_id === playerId);

  // ── Stats globales
  const totalPts   = lbEntry.total_points || 0;
  const totalPreds = playerPreds.length;
  const seriesFin  = state.series.filter(s => s.status === 'finished');

  // Taux de réussite vainqueur série
  let winOk = 0, winTotal = 0;
  // Taux score exact
  let exactOk = 0;
  // Taux matchs individuels
  let gameOk = 0, gameTotal = 0;

  playerPreds.forEach(pred => {
    const s = state.series.find(x => x.id === pred.series_id);
    if (!s || s.status !== 'finished') return;
    winTotal++;
    if (pred.predicted_series_winner === s.series_winner) {
      winOk++;
      if (Number(pred.predicted_series_games) === Number(s.series_games)) exactOk++;
    }
    const sGames = state.games[s.id] || [];
    const gPreds = pred.game_predictions || [];
    sGames.forEach(g => {
      if (g.status !== 'finished' || !g.winner) return;
      gameTotal++;
      const gp = gPreds.find(p => Number(p.game_number) === Number(g.game_number));
      if (gp && gp.predicted_winner === g.winner) gameOk++;
    });
  });

  const pctWin  = winTotal  ? Math.round(winOk  / winTotal  * 100) : null;
  const pctExact= winTotal  ? Math.round(exactOk/ winTotal  * 100) : null;
  const pctGame = gameTotal ? Math.round(gameOk / gameTotal * 100) : null;

  // ── Rang dans le leaderboard
  const rank = state.leaderboard.findIndex(p => p.id === playerId) + 1;

  // ── Séries avec pronostic
  const seriesRows = seriesFin.map(s => {
    const pred = playerPreds.find(p => p.series_id === s.id);
    if (!pred) return `
      <div class="profile-series-row">
        <div class="profile-series-icon" style="background:rgba(255,255,255,0.05)">—</div>
        <div style="flex:1">
          <div class="profile-series-teams">${s.team1} vs ${s.team2}</div>
          <div class="profile-series-pred" style="color:var(--muted)">Pas de pronostic</div>
        </div>
        <div class="profile-pts-badge" style="color:var(--muted)">—</div>
      </div>`;

    const winOk = pred.predicted_series_winner === s.series_winner;
    const exactOk = winOk && Number(pred.predicted_series_games) === Number(s.series_games);
    // Recompute from settings (same logic as computeLeaderboard, avoids stale DB values)
    const roundPoints = getRoundPoints(s.round);
    const _ptsSW = roundPoints.series;
    const _ptsSE = roundPoints.exact;
    const _ptsMW = roundPoints.match;
    let ptsSW  = winOk ? _ptsSW : 0;
    let ptsSE  = exactOk ? _ptsSE : 0;
    const sGamesForPts = state.games[s.id] || [];
    const gPredsForPts = pred.game_predictions || [];
    let ptsGame = 0;
    sGamesForPts.forEach(g => {
      if (g.status !== 'finished' || !g.winner) return;
      const gp = gPredsForPts.find(p => Number(p.game_number) === Number(g.game_number));
      if (gp && gp.predicted_winner === g.winner) ptsGame += _ptsMW;
    });

    // Double down : si actif → matchs doublés toujours ; sw/se doublés si vainqueur correct
    const dd = state.doubleDowns.find(d => d.player_id === playerId && d.series_id === s.id);
    const ddActive = !!dd;
    if (dd) { ptsGame *= 2; if (winOk) { ptsSW *= 2; ptsSE *= 2; } }

    const pts = ptsSW + ptsSE + ptsGame;

    const icon = exactOk ? '🎯' : winOk ? '✓' : '✗';
    const iconBg = exactOk
      ? 'rgba(29,185,84,0.15)' : winOk
      ? 'rgba(245,158,11,0.15)' : 'rgba(232,66,42,0.1)';
    const iconColor = exactOk
      ? 'var(--green)' : winOk
      ? 'var(--amber)' : 'var(--accent)';

    const chips = [];
    if (ptsSW > 0) chips.push(`<span style="color:var(--accent)">+${ptsSW} série</span>`);
    if (ptsSE > 0) chips.push(`<span style="color:var(--green)">+${ptsSE} exact</span>`);
    if (ptsGame > 0) chips.push(`<span style="color:var(--blue)">+${ptsGame} matchs</span>`);
    if (ddActive) chips.push(`<span style="color:var(--gold)">🎲 doublé</span>`);
    if (pts === 0) chips.push(`<span style="color:var(--muted)">0 pt</span>`);

    return `
      <div class="profile-series-row">
        <div class="profile-series-icon" style="background:${iconBg};color:${iconColor};font-size:18px">${icon}</div>
        <div style="flex:1;min-width:0">
          <div class="profile-series-teams" style="display:flex;align-items:center;gap:6px">
            ${s.team1} vs ${s.team2}
            ${dd ? `<span class="dd-badge" style="font-size:9px;padding:2px 6px">🎲</span>` : ''}
          </div>
          <div class="profile-series-pred">
            ${pred.predicted_series_winner} en ${pred.predicted_series_games}
            <span style="color:var(--muted)"> · réel : ${s.series_winner} en ${s.series_games}</span>
          </div>
          <div class="profile-series-result">${chips.join(' · ')}</div>
        </div>
        <div class="profile-pts-badge" style="color:${pts>0?(ddActive?'var(--gold)':'var(--gold)'):'var(--muted)'}">${pts>0?'+'+pts:'—'}</div>
      </div>`;
  }).join('');

  // ── MVP preds — visibles uniquement si le tour est verrouillé (isMvpLocked)
  const isViewingOwnProfile = playerId === state.currentPlayer?.id;
  const actualMvp = String(state.settings['actual_mvp'] ?? '').trim().toLowerCase();

  const mvpRowsArr = ['Premier tour','Demi-finales','Finales de conférence','Finales NBA'].map(round => {
    const mp = mvpPreds.find(p => p.playoff_round === round);
    const locked = isMvpLocked(round);
    const visible = isViewingOwnProfile || locked;

    if (!mp) {
      // Pas de pronostic du tout pour ce tour
      return `
        <div class="profile-series-row">
          <div class="profile-series-icon" style="width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.05);display:flex;align-items:center;justify-content:center;font-size:16px">👑</div>
          <div style="flex:1">
            <div style="font-size:11px;color:var(--muted)">${round}</div>
            <div style="font-size:13px;color:var(--muted);margin-top:2px">Aucun pronostic</div>
          </div>
          ${locked ? '' : '<span class="badge badge-blue">Ouvert</span>'}
        </div>`;
    }

    if (!visible) {
      // Tour pas encore verrouillé et ce n'est pas notre propre profil → caché
      return `
        <div class="profile-series-row">
          <div class="profile-series-icon" style="width:36px;height:36px;border-radius:50%;background:rgba(245,158,11,0.1);display:flex;align-items:center;justify-content:center;font-size:16px">🔒</div>
          <div style="flex:1">
            <div style="font-size:11px;color:var(--muted)">${round}</div>
            <div style="font-size:13px;color:var(--muted);margin-top:2px">Révélé au début du tour</div>
          </div>
          <span class="badge badge-amber">🔒</span>
        </div>`;
    }

    const hit = actualMvp && mp.predicted_mvp?.toLowerCase() === actualMvp;
    const candidate = MVP_CANDIDATES.find(c => c.name === mp.predicted_mvp);
    return `
      <div class="profile-series-row">
        <div class="profile-series-icon" style="width:36px;height:36px;border-radius:50%;overflow:hidden;background:rgba(255,255,255,0.06)">
          ${candidate
            ? `<img src="${playerPhoto(candidate.espnId)}" style="width:100%;height:100%;object-fit:cover;object-position:top" onerror="this.style.display='none'">`
            : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:16px">👑</div>`}
        </div>
        <div style="flex:1">
          <div style="font-size:13px;font-weight:600">${mp.predicted_mvp}</div>
          <div style="font-size:11px;color:var(--muted)">${round}</div>
        </div>
        <span class="badge ${actualMvp?(hit?'badge-green':'badge-red'):'badge-gray'}">${actualMvp?(hit?'✓ Correct':'✗ Raté'):'En attente'}</span>
      </div>`;
  });

  const mvpRows = mvpRowsArr.join('');

  // ── Accuracy bars
  function accBar(pct, color) {
    if (pct === null) return '<div style="font-size:12px;color:var(--muted);padding:0 20px 12px">Pas encore de données</div>';
    return `
      <div style="padding:0 20px 14px">
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
          <span style="color:var(--muted)">${pct}%</span>
        </div>
        <div class="profile-accuracy-bar">
          <div class="profile-accuracy-fill" style="width:${pct}%;background:${color}"></div>
        </div>
      </div>`;
  }

  const html = `
    <div class="profile-overlay" id="profile-overlay" onclick="handleProfileOverlayClick(event)">
      <div class="profile-sheet" onclick="event.stopPropagation()">

        <div class="profile-hero">
          <div class="profile-avatar" style="background:${player.avatar_color}22;color:${player.avatar_color};overflow:hidden;position:relative;cursor:${playerId === state.currentPlayer?.id ? 'pointer' : 'default'}" ${playerId === state.currentPlayer?.id ? `onclick="openAvatarModal('${playerId}', ${!!player.avatar_url})" title="Modifier ma photo"` : ''}>
            ${player.avatar_url
              ? `<img src="${player.avatar_url}" style="width:100%;height:100%;object-fit:cover" onerror="this.style.display='none'">`
              : initials(player.name)}
            ${playerId === state.currentPlayer?.id ? `<div style="position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,0.55);font-size:9px;text-align:center;padding:3px 0;letter-spacing:0.04em;font-weight:700;color:#fff">✏️ PHOTO</div>` : ''}
          </div>
          <div>
            <div class="profile-name">${player.name}</div>
            <div class="profile-sub">Rang #${rank} · ${totalPreds}/${state.series.length} série(s) pronostiquée(s)</div>
          </div>
          <div class="profile-close" onclick="closePlayerProfile()">✕</div>
        </div>
        
        <div class="profile-stats-grid">
          <div class="profile-stat">
            <div class="profile-stat-num" style="color:var(--gold)">${totalPts}</div>
            <div class="profile-stat-lbl">Points</div>
          </div>
          <div class="profile-stat">
            <div class="profile-stat-num" style="color:var(--accent)">${winTotal ? winOk + '/' + winTotal : '—'}</div>
            <div class="profile-stat-lbl">Séries OK</div>
          </div>
          <div class="profile-stat">
            <div class="profile-stat-num" style="color:var(--green)">${winTotal ? exactOk + '/' + winTotal : '—'}</div>
            <div class="profile-stat-lbl">Exacts</div>
          </div>
          <div class="profile-stat">
            <div class="profile-stat-num" style="color:var(--blue)">${gameTotal ? gameOk + '/' + gameTotal : '—'}</div>
            <div class="profile-stat-lbl">Matchs</div>
          </div>
        </div>
        

        <div class="profile-section-hd">Précision</div>
        <div style="padding:0 20px 4px;font-size:11px;color:var(--muted);margin-bottom:4px">Vainqueur de série</div>
        ${accBar(pctWin, 'var(--accent)')}
        <div style="padding:0 20px 4px;font-size:11px;color:var(--muted);margin-bottom:4px">Score exact</div>
        ${accBar(pctExact, 'var(--green)')}
        <div style="padding:0 20px 4px;font-size:11px;color:var(--muted);margin-bottom:4px">Matchs individuels</div>
        ${accBar(pctGame, 'var(--blue)')}

        <div class="profile-section-hd">Séries terminées</div>
        ${seriesFin.length ? seriesRows : '<div style="padding:12px 20px;font-size:13px;color:var(--muted)">Aucune série terminée.</div>'}

        <div class="profile-section-hd">Pronostic Champion</div>
        ${(() => {
          const champPreds = state.championPredictions.filter(p => p.player_id === playerId);
          const actualChampion = String(state.settings['actual_champion'] ?? '').trim();
          if (!champPreds.length) return '<div style="padding:12px 20px;font-size:13px;color:var(--muted)">Aucun pronostic champion.</div>';
          return champPreds.map(cp => {
            const logo = teamLogo(cp.predicted_champion);
            const hit = actualChampion && cp.predicted_champion.toLowerCase() === actualChampion.toLowerCase();
            return `<div class="profile-series-row">
              <div class="profile-series-icon" style="width:36px;height:36px;border-radius:8px;overflow:hidden;background:rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center">
                ${logo ? `<img src="${logo}" style="width:28px;height:28px;object-fit:contain" onerror="this.style.display='none'">` : '🏆'}
              </div>
              <div style="flex:1">
                <div style="font-size:13px;font-weight:600">${cp.predicted_champion}</div>
                <div style="font-size:11px;color:var(--muted)">${cp.playoff_round}</div>
              </div>
              <span class="badge ${actualChampion?(hit?'badge-green':'badge-red'):'badge-gray'}">${actualChampion?(hit?'✓ Correct':'✗ Raté'):'En attente'}</span>
            </div>`;
          }).join('');
        })()}
        <div class="profile-section-hd">Pronostics MVP</div>
        ${mvpRows}

        ${playerId === state.currentPlayer?.id ? `
        <div style="padding:16px 20px 8px">
          <button id="push-toggle-btn" class="btn btn-ghost btn-sm btn-block" style="font-size:12px">
            🔔 Chargement…
          </button>
        </div>` : ''}

      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
  // Initialiser l'état du bouton push si c'est le profil du joueur connecté
  if (playerId === state.currentPlayer?.id) {
    setTimeout(_updatePushBtn, 100);
  }
}

function closePlayerProfile() {
  const el = document.getElementById('profile-overlay');
  if (el) el.remove();
}

function handleProfileOverlayClick(e) {
  if (e.target.id === 'profile-overlay') closePlayerProfile();
}

// ══════════════════════════════════════════════════
// RÈGLES DU JEU
// ══════════════════════════════════════════════════
function openRules() {
  const existing = document.getElementById('rules-overlay');
  if (existing) existing.remove();
  document.body.insertAdjacentHTML('beforeend', renderRulesHTML());
}

function closeRules() {
  const el = document.getElementById('rules-overlay');
  if (el) el.remove();
}

function handleRulesOverlayClick(e) {
  if (e.target.id === 'rules-overlay') closeRules();
}

function renderRulesHTML() {
  return `
  <div class="rules-overlay" id="rules-overlay" onclick="handleRulesOverlayClick(event)">
    <div class="rules-sheet" onclick="event.stopPropagation()">
      <div class="rules-handle"></div>

      <div class="rules-hero">
        <span style="font-size:28px">📖</span>
        <div>
          <div class="rules-title">Règles <em>du jeu</em></div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">NBA Playoffs 2026</div>
        </div>
        <button class="rules-close" onclick="closeRules()">✕</button>
      </div>

      <!-- RÉSUMÉ RAPIDE EN CARDS -->
      <div class="rules-cards">
        <div class="rules-card">
          <div class="rules-card-icon">🧠</div>
          <div class="rules-card-title">Pronostique</div>
          <div class="rules-card-body">Avant chaque série : choisis le vainqueur, le score et le gagnant de chaque match.</div>
        </div>
        <div class="rules-card">
          <div class="rules-card-icon">🔒</div>
          <div class="rules-card-title">Verrouillage</div>
          <div class="rules-card-body">Dès le coup d'envoi, plus de modifications. Les pronos de tout le monde sont révélés.</div>
        </div>
        <div class="rules-card">
          <div class="rules-card-icon">🏆</div>
          <div class="rules-card-title">Gagne des pts</div>
          <div class="rules-card-body">Bon vainqueur, score exact, bons matchs… chaque prédiction correcte rapporte des points.</div>
        </div>
        <div class="rules-card">
          <div class="rules-card-icon">🎲</div>
          <div class="rules-card-title">Bonus risqué</div>
          <div class="rules-card-body">1 seul bonus pour tout le tournoi. Les points gagnés sur la série sont doublés. Annulable librement tant que la série n'a pas commencé.</div>
        </div>
      </div>

      <!-- BARÈME DES POINTS -->
      <div class="rules-section">
        <div class="rules-section-title">Barème des points</div>
        <div class="rules-card" style="padding:12px 14px">
          <table class="rules-pts-table">
            <thead>
              <tr>
                <th>Bonne prédiction</th>
                <th style="text-align:right">Points</th>
              </tr>
            </thead>
            <thead>
              <tr>
                <th>Bonne prédiction</th>
                <th style="text-align:right">R1</th>
                <th style="text-align:right">1/2</th>
                <th style="text-align:right">Conf.</th>
                <th style="text-align:right">Finale</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>🏀 Bon vainqueur d'un match</td>
                <td style="text-align:right">3</td>
                <td style="text-align:right">4</td>
                <td style="text-align:right">5</td>
                <td style="text-align:right">6</td>
              </tr>
              <tr>
                <td>📊 Bon vainqueur de la série</td>
                <td style="text-align:right">5</td>
                <td style="text-align:right">7</td>
                <td style="text-align:right">9</td>
                <td style="text-align:right">10</td>
              </tr>
              <tr>
                <td>🎯 Score exact de la série (ex : 4-2)</td>
                <td style="text-align:right">10</td>
                <td style="text-align:right">12</td>
                <td style="text-align:right">14</td>
                <td style="text-align:right">16</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- COMMENT JOUER -->
      <div class="rules-section">
        <div class="rules-section-title">Comment jouer</div>
        <div class="rules-card" style="padding:4px 14px">
          <div class="rules-detail-row">
            <span class="rules-detail-icon">1️⃣</span>
            <div class="rules-detail-text">
              <strong>Choisis le vainqueur de la série</strong> et en combien de matchs (4, 5, 6 ou 7).
            </div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">2️⃣</span>
            <div class="rules-detail-text">
              <strong>Pronostique chaque match</strong> — tu dois renseigner les 7 matchs potentiels pour valider.
            </div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">3️⃣</span>
            <div class="rules-detail-text">
              <strong>Valide avant le coup d'envoi</strong> — le verrou tombe automatiquement à la date de début.
              <em>Tu peux modifier autant de fois que tu veux avant ça.</em>
            </div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">4️⃣</span>
            <div class="rules-detail-text">
              <strong>Suis les résultats</strong> en temps réel — le classement se met à jour match par match.
            </div>
          </div>
        </div>
      </div>

      <!-- LES 4 TOURS -->
      <div class="rules-section">
        <div class="rules-section-title">Les 4 tours des Playoffs</div>
        <div class="rules-card" style="padding:4px 14px">
          <div class="rules-detail-row">
            <span class="rules-detail-icon">🥊</span>
            <div class="rules-detail-text"><strong>Premier tour</strong><em>16 équipes · 8 séries</em></div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">⚡</span>
            <div class="rules-detail-text"><strong>Demi-finales de conférence</strong><em>8 équipes · 4 séries</em></div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">🔥</span>
            <div class="rules-detail-text"><strong>Finales de conférence</strong><em>4 équipes · 2 séries (Est & Ouest)</em></div>
          </div>
          <div class="rules-detail-row">
            <span class="rules-detail-icon">👑</span>
            <div class="rules-detail-text"><strong>Finales NBA</strong><em>Les 2 meilleurs s'affrontent pour le titre</em></div>
          </div>
        </div>
      </div>

      <!-- CHAMPION & MVP -->
      <div class="rules-section">
        <div class="rules-section-title">Champion & MVP</div>
        <div class="rules-card" style="padding:12px 14px">
          <div style="font-size:12px;color:var(--muted);margin-bottom:10px;line-height:1.6">
            En plus des séries, parie sur le <strong style="color:var(--text)">Champion NBA</strong> et le <strong style="color:var(--text)">MVP des Playoffs</strong>. Tu peux faire ce pronostic à chaque tour — plus tu t'engages tôt, plus les points sont élevés.
          </div>
          <table class="rules-pts-table">
            <thead>
              <tr>
                <th>Round du pronostic</th>
                <th style="text-align:right">🏆 Champion</th>
                <th style="text-align:right">👑 MVP</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Premier tour</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">20 pts</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">25 pts</td></tr>
              <tr><td>Demi-finales</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">12 pts</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">15 pts</td></tr>
              <tr><td>Finales de conf.</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">8 pts</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">10 pts</td></tr>
              <tr><td>Finales NBA</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">4 pts</td><td style="text-align:right;font-family:'Barlow Condensed',sans-serif;font-size:14px;font-weight:800;color:var(--gold)">5 pts</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- BONUS RISQUÉ -->
      <div class="rules-dd-box">
        <div class="rules-dd-title">🎲 Le Bonus Risqué</div>
        <div class="rules-dd-row">
          <span>✦</span>
          <span><strong style="color:var(--text)">1 seul bonus pour tout le tournoi</strong>, à placer sur la série de ton choix.</span>
        </div>
        <div class="rules-dd-row">
          <span>✦</span>
          <span>Si tu trouves le bon vainqueur → <strong style="color:var(--gold)">tous tes points sur cette série sont × 2</strong> (matchs + série + score exact).</span>
        </div>
        <div class="rules-dd-row">
          <span>✦</span>
          <span>Si tu te trompes → tu marques 0, comme d'habitude. Pas de malus.</span>
        </div>
        <div class="rules-dd-row">
          <span>✦</span>
          <span>Activable et annulable librement <strong style="color:var(--text)">avant le verrouillage</strong> de la série.</span>
        </div>
        <div class="rules-dd-row">
          <span>✦</span>
          <span>Visible par tout le monde une fois la série verrouillée. 👀</span>
        </div>
      </div>

      <!-- CONSEILS -->
      <div class="rules-tip">
        <strong>💡 Quelques conseils</strong><br>
        Ne pas oublier le bonus risqué — c'est souvent là que les classements basculent.<br>
        Pronostiquer le Champion tôt si tu es sûr d'une équipe.<br>
        Les matchs individuels comptent — même si tu rates la série, tu peux grappiller des points.<br>
        Surveille le classement — il évolue à chaque match, les renversements sont fréquents.
      </div>

      <div style="padding:20px 16px 0">
        <button class="btn btn-ghost btn-block" onclick="closeRules()">Fermer</button>
      </div>

    </div>
  </div>`;
}

// ══════════════════════════════════════════════════
// MVP PICKER DATA & LOGIC
// ══════════════════════════════════════════════════
const MVP_CANDIDATES = [
  { name:'Shai Gilgeous-Alexander', short:'SGA',       team:'OKC Thunder',     espnId:'4278073' },
  { name:'Nikola Jokic',            short:'Jokic',     team:'Denver Nuggets',  espnId:'3112335' },
  { name:'Luka Doncic',             short:'Doncic',    team:'LA Lakers',       espnId:'3945274' },
  { name:'Jalen Brunson',           short:'Brunson',   team:'NY Knicks',       espnId:'3934672' },
  { name:'Anthony Edwards',         short:'Ant',       team:'Minnesota',       espnId:'4594268' },
  { name:'Karl-Anthony Towns',      short:'KAT',       team:'NY Knicks',       espnId:'3136779' },
  { name:'Cade Cunningham',         short:'Cade',      team:'Detroit Pistons', espnId:'4432166' },
  { name:'Donovan Mitchell',        short:'Spida',     team:'Cleveland Cavs',  espnId:'3908809' },
  { name:'Giannis Antetokounmpo',   short:'Giannis',   team:'Milwaukee Bucks', espnId:'3032977' },
  { name:'LeBron James',            short:'LeBron',    team:'LA Lakers',       espnId:'1966'    },
  { name:'Stephen Curry',           short:'Curry',     team:'Golden State',    espnId:'3975'    },
  { name:'Kevin Durant',            short:'KD',        team:'Houston Rockets', espnId:'3202'    },
  { name:'Jalen Johnson',           short:'J. Johnson',team:'Atlanta Hawks',   espnId:'4431688' },
  { name:'Victor Wembanyama',       short:'Wemby',     team:'San Antonio',     espnId:'4896397' },
  { name:'Evan Mobley',             short:'Mobley',    team:'Cleveland Cavs',  espnId:'4431677' },
];

function playerPhoto(espnId) {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${espnId}.png`;
}

// State for the MVP picker modal
let mvpPickerState = { open:false, round:null };

function openMvpPicker(round) {
  mvpPickerState = { open:true, round };
  const existing = document.getElementById('mvp-overlay');
  if (existing) existing.remove();

  const pred = myMvpPred(round);
  const existingName = pred?.predicted_mvp || '';
  const isCandidate = MVP_CANDIDATES.some(c => c.name === existingName);

  const candidatesHTML = MVP_CANDIDATES.map(c => `
    <div class="mvp-card ${existingName===c.name?'selected':''}" id="mvpc-${c.espnId}" onclick="pickMvpDirect(event,'${round}','${c.name}','${c.espnId}')">
      <div class="mvp-card-photo">
        <img src="${playerPhoto(c.espnId)}" alt="${c.short}"
          onerror="this.parentElement.innerHTML='<div style=\'width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:20px;\'>🏀</div>'">
      </div>
      <div class="mvp-card-name">${c.short}</div>
      <div class="mvp-card-team">${c.team}</div>
    </div>
  `).join('');

  const html = `
    <div class="mvp-overlay" id="mvp-overlay" onclick="handleMvpOverlayClick(event)">
      <div class="mvp-sheet" onclick="event.stopPropagation()">
        <div class="mvp-sheet-handle"></div>
        <div class="mvp-sheet-title">Pronostic MVP</div>
        <div class="mvp-sheet-sub">${round} — Clique pour sélectionner directement</div>
        <div class="mvp-grid" id="mvp-grid">${candidatesHTML}</div>
        <div class="mvp-other-box ${!isCandidate&&existingName?'active':''}" id="mvp-other-box">
          <div style="font-size:12px;font-weight:600;color:var(--muted);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.06em">Autre joueur</div>
          <input id="mvp-other-input" type="text" placeholder="Nom du joueur..."
            value="${!isCandidate?existingName:''}"
            oninput="onMvpOtherInput(this.value)"
            style="margin-bottom:8px">
          <button class="btn btn-gold btn-sm btn-block" onclick="confirmMvpOther('${round}')">
            👑 Confirmer ce joueur
          </button>
        </div>
        <button class="btn btn-ghost btn-sm btn-block" onclick="closeMvpPicker()" style="margin-top:6px">Annuler</button>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
}

function closeMvpPicker() {
  mvpPickerState.open = false;
  const el = document.getElementById('mvp-overlay');
  if (el) el.remove();
}

// FIX 1 & 3: clic joueur = sélection + sauvegarde immédiate, sans recréer le DOM
async function pickMvpDirect(e, round, name, espnId) {
  e.stopPropagation();
  // Highlight sélectionné en DOM pur, sans re-render
  document.querySelectorAll('#mvp-grid .mvp-card').forEach(el => el.classList.remove('selected'));
  document.getElementById('mvpc-' + espnId)?.classList.add('selected');
  // Désactiver "Autre"
  document.getElementById('mvp-other-box')?.classList.remove('active');
  document.getElementById('mvp-other-input') && (document.getElementById('mvp-other-input').value = '');
  // Sauvegarder directement
  closeMvpPicker();
  await saveMvpPrediction(round, name);
}

// FIX 2: oninput ne recrée jamais le DOM
function onMvpOtherInput(val) {
  const box = document.getElementById('mvp-other-box');
  if (box) box.classList.toggle('active', val.length > 0);
  // Désélectionner les cartes joueurs
  if (val.length > 0) {
    document.querySelectorAll('#mvp-grid .mvp-card').forEach(el => el.classList.remove('selected'));
  }
}

async function confirmMvpOther(round) {
  const val = document.getElementById('mvp-other-input')?.value.trim();
  if (!val) return toast('Entre un nom de joueur !');
  closeMvpPicker();
  await saveMvpPrediction(round, val);
}

function handleMvpOverlayClick(e) {
  if (e.target.id === 'mvp-overlay') closeMvpPicker();
}

// ══════════════════════════════════════════════════
// AVATAR MODAL
// ══════════════════════════════════════════════════
function openAvatarModal(playerId, hasPhoto) {
  const existing = document.getElementById('avatar-modal');
  if (existing) existing.remove();

  const html = `
    <div id="avatar-modal" style="
      position:fixed;inset:0;z-index:400;
      background:rgba(0,0,0,0.72);
      backdrop-filter:blur(8px);
      display:flex;align-items:flex-end;justify-content:center;
      animation:fadeIn .2s ease;
    " onclick="closeAvatarModal(event)">
      <div style="
        width:100%;max-width:480px;
        background:var(--card2);
        border-radius:24px 24px 0 0;
        border-top:1px solid var(--border2);
        padding:20px 20px 40px;
      " onclick="event.stopPropagation()">
        <div style="width:40px;height:4px;border-radius:2px;background:var(--border2);margin:0 auto 20px"></div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:900;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px">
          Photo de profil
        </div>
        <div style="font-size:13px;color:var(--muted);margin-bottom:20px">
          ${hasPhoto ? 'Remplace ou supprime ta photo actuelle.' : 'Ajoute une photo à ton profil.'}
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          <button onclick="document.getElementById('avatar-modal').remove();triggerAvatarUpload('${playerId}', closePlayerProfile)" style="
            display:flex;align-items:center;gap:14px;
            background:rgba(255,255,255,0.06);border:1.5px solid var(--border2);
            border-radius:14px;padding:14px 16px;cursor:pointer;
            color:var(--text);font-family:'Barlow',sans-serif;font-size:14px;font-weight:600;
            text-align:left;transition:background .18s;
          " onmouseover="this.style.background='rgba(255,255,255,0.11)'" onmouseout="this.style.background='rgba(255,255,255,0.06)'">
            <span style="font-size:22px">📷</span>
            <div>
              <div>${hasPhoto ? 'Changer la photo' : 'Ajouter une photo'}</div>
              <div style="font-size:11px;color:var(--muted);font-weight:400;margin-top:2px">JPG, PNG ou WEBP · max 3 Mo</div>
            </div>
          </button>
          ${hasPhoto ? `
          <button onclick="deleteAvatar('${playerId}')" style="
            display:flex;align-items:center;gap:14px;
            background:rgba(232,66,42,0.08);border:1.5px solid rgba(232,66,42,0.25);
            border-radius:14px;padding:14px 16px;cursor:pointer;
            color:#ff8068;font-family:'Barlow',sans-serif;font-size:14px;font-weight:600;
            text-align:left;transition:background .18s;
          " onmouseover="this.style.background='rgba(232,66,42,0.15)'" onmouseout="this.style.background='rgba(232,66,42,0.08)'">
            <span style="font-size:22px">🗑</span>
            <div>
              <div>Supprimer la photo</div>
              <div style="font-size:11px;color:rgba(255,128,104,0.6);font-weight:400;margin-top:2px">Retour aux initiales colorées</div>
            </div>
          </button>` : ''}
          <button onclick="closeAvatarModal()" style="
            background:transparent;border:none;color:var(--muted);
            font-family:'Barlow',sans-serif;font-size:13px;font-weight:600;
            padding:10px;cursor:pointer;
          ">Annuler</button>
        </div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
}

function closeAvatarModal(e) {
  if (!e || e.target.id === 'avatar-modal') {
    document.getElementById('avatar-modal')?.remove();
  }
}

async function deleteAvatar(playerId) {
  document.getElementById('avatar-modal')?.remove();
  const { error } = await sb.from('players').update({ avatar_url: null }).eq('id', playerId);
  if (error) { console.error(error); return toast('❌ Erreur suppression photo'); }
  await loadPlayers();
  if (state.currentPlayer?.id === playerId) {
    state.currentPlayer = state.players.find(p => p.id === playerId) || state.currentPlayer;
    state.currentPlayer.avatar_url = null;
    localStorage.setItem('nba26_player', JSON.stringify(state.currentPlayer));
  }
  computeLeaderboard();
  toast('✅ Photo supprimée');
  closePlayerProfile();
  render();
}

