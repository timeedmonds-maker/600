const state = {
  games: [],
  payload: null,
};

const els = {
  select: document.getElementById('game-select'),
  manual: document.getElementById('manual-game-id'),
  filter: document.getElementById('player-filter'),
  refresh: document.getElementById('refresh-scoreboard'),
  load: document.getElementById('load-game'),
  status: document.getElementById('status'),
  summary: document.getElementById('summary'),
  tables: document.getElementById('tables'),
  diagnostics: document.getElementById('diagnostics'),
};

function setStatus(message, isError = false) {
  els.status.innerHTML = isError ? `<strong>${message}</strong>` : message;
  els.status.style.color = isError ? 'var(--bad)' : 'var(--muted)';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseClockToSecondsRemaining(clock) {
  if (!clock || typeof clock !== 'string') return 0;
  const match = clock.match(/PT(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?/i);
  if (!match) return 0;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2] ?? 0);
  return Math.round(minutes * 60 + seconds);
}

function formatRate(value) {
  return value == null ? '—' : value.toFixed(1);
}

function formatPct(value) {
  return value == null ? '—' : `${(value * 100).toFixed(1)}%`;
}

function formatDelta(sec) {
  if (sec == null) return '—';
  const sign = sec > 0 ? '+' : '';
  return `${sign}${sec}s`;
}

function deltaClass(sec) {
  if (sec == null) return '';
  if (Math.abs(sec) <= 2) return 'delta-good';
  if (Math.abs(sec) <= 10) return 'delta-warn';
  return 'delta-bad';
}

function formatInt(value) {
  return value == null ? '—' : String(value);
}

async function fetchJson(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function renderGames() {
  els.select.innerHTML = '';
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = state.games.length ? 'Choose a game' : 'No games found on current slate';
  els.select.appendChild(empty);

  state.games.forEach((game) => {
    const option = document.createElement('option');
    option.value = game.gameId;
    option.textContent = game.display;
    els.select.appendChild(option);
  });

  const orlMin = state.games.find((g) => g.label === 'ORL @ MIN');
  if (orlMin) {
    els.select.value = orlMin.gameId;
    setStatus(`Loaded current NBA slate. <strong>ORL @ MIN</strong> was found and preselected.`);
  } else if (state.games.length) {
    setStatus(`Loaded current NBA slate with <strong>${state.games.length}</strong> games.`);
  } else {
    setStatus('No games returned from the current NBA slate feed.', true);
  }
}

function buildSummary(payload) {
  const { meta, teams, diagnostics } = payload;
  const trusted = diagnostics.validation?.trusted;
  const cards = [
    { kicker: 'Game', value: `${teams.away.tricode} @ ${teams.home.tricode}`, small: `${meta.gameStatusText} · P${meta.period} ${meta.gameClock || ''}`.trim() },
    { kicker: 'Trust', value: trusted ? 'trusted' : diagnostics.resolution.status, small: diagnostics.validation?.exactMinuteAuditAvailable ? `Largest exact minute delta: ${diagnostics.validation?.largestMinuteDeltaSec ?? '—'}s` : 'Exact feed minute audit unavailable' },
    { kicker: 'Open lineup match', value: diagnostics.resolution.currentLineups.homeMatches && diagnostics.resolution.currentLineups.awayMatches ? 'matched' : 'warning', small: `Home ${diagnostics.resolution.currentLineups.homeMatches ? '✓' : '✕'} · Away ${diagnostics.resolution.currentLineups.awayMatches ? '✓' : '✕'}` },
    { kicker: 'Counted possessions', value: String(diagnostics.validation?.countedPossessions ?? 0), small: `${teams.away.tricode} ${diagnostics.validation?.awayCountedPossessions ?? 0} · ${teams.home.tricode} ${diagnostics.validation?.homeCountedPossessions ?? 0}` },
    { kicker: 'Snapshots stored', value: String(meta.snapshotsStored), small: meta.lastSnapshotAt ? `Last snapshot ${new Date(meta.lastSnapshotAt).toLocaleTimeString()}` : 'Completed games do not need open-stint patching' },
  ];

  els.summary.innerHTML = cards.map((card) => `
    <article class="summary-card">
      <div class="kicker">${card.kicker}</div>
      <div class="value">${card.value}</div>
      <div class="small">${card.small}</div>
    </article>
  `).join('');
}

function playerMatches(name) {
  const q = els.filter.value.trim().toLowerCase();
  return !q || name.toLowerCase().includes(q);
}

function buildTeamTable(team) {
  const rows = team.players.filter((player) => playerMatches(player.name));
  return `
    <section class="team-block">
      <div class="team-header">
        <h2>${team.name} (${team.tricode})</h2>
        <div>${rows.length} players shown</div>
      </div>
      <div class="table-card">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Min</th>
              <th>Feed</th>
              <th>Δ exact</th>
              <th>On ORTG</th>
              <th>On DRTG</th>
              <th>On Net</th>
              <th>On PF</th>
              <th>On PA</th>
              <th>On Off poss</th>
              <th>On Def poss</th>
              <th>Off ORTG</th>
              <th>Off DRTG</th>
              <th>Off Net</th>
              <th>Off PF</th>
              <th>Off PA</th>
              <th>Off Off poss</th>
              <th>Off Def poss</th>
              <th>On TS%</th>
              <th>On eFG%</th>
              <th>On 2PT%</th>
              <th>On 3PT%</th>
              <th>On +/-</th>
              <th>Box +/-</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((player) => `
              <tr>
                <td>${escapeHtml(player.name)}${player.starter ? ' ★' : ''}</td>
                <td>${player.parsedMinutes}</td>
                <td>${player.feedMinutes ?? '—'}</td>
                <td class="${deltaClass(player.minuteDeltaSec)}">${formatDelta(player.minuteDeltaSec)}</td>
                <td>${formatRate(player.on.offensiveRating)}</td>
                <td>${formatRate(player.on.defensiveRating)}</td>
                <td>${formatRate(player.on.netRating)}</td>
                <td>${formatInt(player.on.points)}</td>
                <td>${formatInt(player.on.oppPoints)}</td>
                <td>${formatInt(player.on.poss)}</td>
                <td>${formatInt(player.on.oppPoss)}</td>
                <td>${formatRate(player.off.offensiveRating)}</td>
                <td>${formatRate(player.off.defensiveRating)}</td>
                <td>${formatRate(player.off.netRating)}</td>
                <td>${formatInt(player.off.points)}</td>
                <td>${formatInt(player.off.oppPoints)}</td>
                <td>${formatInt(player.off.poss)}</td>
                <td>${formatInt(player.off.oppPoss)}</td>
                <td>${formatPct(player.on.tsPct)}</td>
                <td>${formatPct(player.on.efgPct)}</td>
                <td>${formatPct(player.on.twoPtPct)}</td>
                <td>${formatPct(player.on.threePtPct)}</td>
                <td>${player.on.plusMinus}</td>
                <td>${player.boxPlusMinus ?? '—'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderSimpleList(items, formatter) {
  if (!items || !items.length) return '<div class="diag-list"><div>None</div></div>';
  return `<ul class="warning-list">${items.map((item) => `<li>${formatter(item)}</li>`).join('')}</ul>`;
}

function allPlayers(payload) {
  return [
    ...payload.teams.away.players.map((row) => ({ side: 'away', teamId: payload.teams.away.teamId, tricode: payload.teams.away.tricode, row })),
    ...payload.teams.home.players.map((row) => ({ side: 'home', teamId: payload.teams.home.teamId, tricode: payload.teams.home.tricode, row })),
  ];
}

function getSelectedPlayer(payload) {
  const query = els.filter.value.trim().toLowerCase();
  if (!query) return null;
  const matches = allPlayers(payload).filter((entry) => playerMatches(entry.row.name));
  if (matches.length === 1) return matches[0];
  const exact = matches.find((entry) => entry.row.name.toLowerCase() === query);
  return exact || null;
}

function computePlayerForensics(payload, selected) {
  const playerId = Number(selected.row.personId);
  const teamId = Number(selected.teamId);
  const side = selected.side;
  const countedPossessions = (payload.diagnostics.possessions || []).filter((possession) => possession.counted);
  const summary = {
    onOffPoss: 0,
    onDefPoss: 0,
    offOffPoss: 0,
    offDefPoss: 0,
    onPF: 0,
    onPA: 0,
    offPF: 0,
    offPA: 0,
    onPlusMinus: 0,
    offPlusMinus: 0,
  };

  const possessionRows = countedPossessions
    .filter((possession) => possession.teamId === teamId || possession.opponentTeamId === teamId)
    .map((possession) => {
      const lineup = side === 'home' ? possession.countedLineup?.home || [] : possession.countedLineup?.away || [];
      const playerOn = lineup.includes(playerId);
      const teamOnOffense = possession.teamId === teamId;
      const teamPoints = teamOnOffense ? possession.ptsFor : possession.ptsAgainst;
      const oppPoints = teamOnOffense ? possession.ptsAgainst : possession.ptsFor;
      const bucket = playerOn ? 'on' : 'off';
      if (playerOn) {
        if (teamOnOffense) summary.onOffPoss += 1;
        else summary.onDefPoss += 1;
        summary.onPF += teamPoints;
        summary.onPA += oppPoints;
      } else {
        if (teamOnOffense) summary.offOffPoss += 1;
        else summary.offDefPoss += 1;
        summary.offPF += teamPoints;
        summary.offPA += oppPoints;
      }
      return {
        id: possession.id,
        period: possession.period,
        startClock: possession.startClock,
        endClock: possession.endClock,
        team: possession.team,
        teamOnOffense,
        playerOn,
        teamPoints,
        oppPoints,
        closeReason: possession.closeReason,
        triggerLineup: side === 'home' ? possession.triggerLineup?.home || [] : possession.triggerLineup?.away || [],
        resolvedLineup: side === 'home' ? possession.resolvedLineup?.home || [] : possession.resolvedLineup?.away || [],
        countedLineup: lineup,
        startRemaining: possession.startRemaining ?? parseClockToSecondsRemaining(possession.startClock),
        endRemaining: possession.endRemaining ?? parseClockToSecondsRemaining(possession.endClock),
        boundaryResolved: !!possession.boundaryResolved,
        boundaryPhase: possession.boundaryResolution?.phase || '—',
        trigger: possession.trigger,
        continuationType: possession.continuationType || 'standard',
        continuationNotes: possession.continuationNotes || [],
        retainedPossessionLock: !!possession.retainedPossessionLock,
      };
    });

  summary.onPlusMinus = summary.onPF - summary.onPA;
  summary.offPlusMinus = summary.offPF - summary.offPA;

  const playerSubBatches = (payload.diagnostics.subBatches || [])
    .filter((batch) => Number(batch.teamId) === teamId && (batch.out || []).includes(playerId) || Number(batch.teamId) === teamId && (batch.in || []).includes(playerId))
    .map((batch) => {
      const boundaryRemaining = parseClockToSecondsRemaining(batch.clock);
      const nearby = possessionRows.filter((possession) => possession.period === batch.period && (
        Math.abs((possession.startRemaining ?? 0) - boundaryRemaining) <= 45 ||
        Math.abs((possession.endRemaining ?? 0) - boundaryRemaining) <= 45
      )).slice(0, 8);
      return {
        ...batch,
        action: (batch.in || []).includes(playerId) ? ((batch.out || []).includes(playerId) ? 'in/out same clock' : 'sub in') : 'sub out',
        nearby,
      };
    });

  return { summary, possessionRows, playerSubBatches };
}

function buildForensicSection(payload) {
  const selected = getSelectedPlayer(payload);
  if (!selected) {
    const q = els.filter.value.trim();
    return q ? `
      <section class="diag-card diag-card-full">
        <h3>Selected-player forensic audit</h3>
        <div class="diag-list"><div>Type a filter that resolves to a single player to unlock possession-forensic debugging.</div></div>
      </section>
    ` : '';
  }

  const { summary, possessionRows, playerSubBatches } = computePlayerForensics(payload, selected);
  const row = selected.row;
  const boundaryResolvedCount = possessionRows.filter((possession) => possession.boundaryResolved).length;
  const comparisonRows = [
    ['On PF', summary.onPF, row.on.points],
    ['On PA', summary.onPA, row.on.oppPoints],
    ['On offensive possessions', summary.onOffPoss, row.on.poss],
    ['On defensive possessions', summary.onDefPoss, row.on.oppPoss],
    ['On +/-', summary.onPlusMinus, row.on.plusMinus],
    ['Box +/-', row.boxPlusMinus ?? '—', row.boxPlusMinus ?? '—'],
  ];

  const topPossessions = possessionRows
    .filter((possession) => playerSubBatches.some((batch) => batch.nearby.some((nearby) => nearby.id === possession.id)))
    .slice(0, 16);

  return `
    <section class="diag-card diag-card-full">
      <h3>Selected-player forensic audit · ${escapeHtml(row.name)} (${selected.tricode})</h3>
      <div class="forensic-summary-grid">
        <article class="summary-card compact-card">
          <div class="kicker">On score</div>
          <div class="value">${summary.onPF}-${summary.onPA}</div>
          <div class="small">Parsed score split while ${escapeHtml(row.name)} was on court</div>
        </article>
        <article class="summary-card compact-card">
          <div class="kicker">On offensive possessions</div>
          <div class="value">${summary.onOffPoss}</div>
          <div class="small">Used for On ORTG denominator</div>
        </article>
        <article class="summary-card compact-card">
          <div class="kicker">On defensive possessions</div>
          <div class="value">${summary.onDefPoss}</div>
          <div class="small">Used for On DRTG denominator</div>
        </article>
        <article class="summary-card compact-card">
          <div class="kicker">On +/-</div>
          <div class="value">${summary.onPlusMinus}</div>
          <div class="small">Box +/- ${row.boxPlusMinus ?? '—'}</div>
        </article>
        <article class="summary-card compact-card">
          <div class="kicker">Boundary-resolved possessions</div>
          <div class="value">${boundaryResolvedCount}</div>
          <div class="small">Same-clock sub-boundary ownership patches touching this player audit</div>
        </article>
        <article class="summary-card compact-card">
          <div class="kicker">Retained-control possessions</div>
          <div class="value">${possessionRows.filter((p) => p.retainedPossessionLock || p.continuationType !== 'standard').length}</div>
          <div class="small">Possessions continued through retained-control dead balls / free throws</div>
        </article>
      </div>
      <div class="table-card mini-table-card">
        <table>
          <thead>
            <tr>
              <th>Metric</th>
              <th>Forensic rebuild</th>
              <th>Player row</th>
            </tr>
          </thead>
          <tbody>
            ${comparisonRows.map(([label, forensicValue, rowValue]) => `
              <tr>
                <td>${label}</td>
                <td>${forensicValue}</td>
                <td>${rowValue}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="diag-grid forensic-grid">
        <section class="diag-card nested-card">
          <h3>Boundary sub batches for ${escapeHtml(row.name)}</h3>
          ${renderSimpleList(playerSubBatches, (batch) => `${batch.team} P${batch.period} ${batch.clock} · ${batch.action} · out [${batch.out.join(', ')}] in [${batch.in.join(', ')}] → [${batch.result.join(', ')}]`)}
        </section>
        <section class="diag-card nested-card">
          <h3>Possessions nearest those boundaries</h3>
          ${renderSimpleList(topPossessions, (possession) => `${possession.team} P${possession.period} ${possession.startClock}→${possession.endClock} · ${possession.playerOn ? 'player ON' : 'player OFF'} · ${possession.teamOnOffense ? 'offense' : 'defense'} · ${possession.teamPoints}-${possession.oppPoints} · ${possession.closeReason}${possession.boundaryResolved ? ` · boundary ${possession.boundaryPhase}` : ''}${possession.continuationType && possession.continuationType !== 'standard' ? ` · ${possession.continuationType}` : ''}`)}
        </section>
      </div>
      <div class="table-card mini-table-card">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>P</th>
              <th>Window</th>
              <th>Team in control</th>
              <th>Player state</th>
              <th>Role</th>
              <th>Team pts</th>
              <th>Opp pts</th>
              <th>Close</th>
              <th>Trigger</th>
              <th>Boundary</th>
              <th>Continuation</th>
              <th>Counted lineup</th>
            </tr>
          </thead>
          <tbody>
            ${possessionRows.slice(0, 40).map((possession) => `
              <tr>
                <td>${possession.id}</td>
                <td>${possession.period}</td>
                <td>${possession.startClock}→${possession.endClock}</td>
                <td>${possession.team}</td>
                <td>${possession.playerOn ? 'ON' : 'OFF'}</td>
                <td>${possession.teamOnOffense ? 'offense' : 'defense'}</td>
                <td>${possession.teamPoints}</td>
                <td>${possession.oppPoints}</td>
                <td>${possession.closeReason}</td>
                <td>${possession.trigger}</td>
                <td>${possession.boundaryResolved ? `resolved (${possession.boundaryPhase})` : '—'}</td>
                <td>${possession.continuationType}${possession.retainedPossessionLock ? ' · lock' : ''}</td>
                <td><code>${possession.countedLineup.join(', ')}</code></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function buildDiagnostics(payload) {
  const { diagnostics } = payload;
  const current = diagnostics.resolution.currentLineups;
  const validation = diagnostics.validation || {};
  const possessions = diagnostics.possessions || [];
  const clusters = diagnostics.clusters || [];
  const actions = diagnostics.reconciliationActions || [];
  const globalSummary = diagnostics.globalPlusMinusSummary || {};
  const plusMinusAudit = diagnostics.plusMinusAudit || [];
  const blameScores = diagnostics.possessionBlameScores || [];
  const contributionMatrix = diagnostics.possessionContributionMatrix || [];

  els.diagnostics.innerHTML = `
    ${buildForensicSection(payload)}
    <div class="diag-grid">
      <section class="diag-card">
        <h3>Validation summary</h3>
        <div class="diag-list">
          <div>Trusted: <strong>${validation.trusted ? 'yes' : 'no'}</strong></div>
          <div>Lineup state valid: <strong>${validation.lineupStateValid ? 'yes' : 'no'}</strong></div>
          <div>Impossible possessions: <strong>${validation.impossiblePossessions ?? 0}</strong></div>
          <div>Possession balance reasonable: <strong>${validation.possessionBalanceReasonable ? 'yes' : 'no'}</strong></div>
          <div>Widespread +/- mismatch: <strong>${validation.widespreadPlusMinusMismatch ? 'yes' : 'no'}</strong></div>
          <div>Exact minute audit: <strong>${validation.exactMinuteAuditAvailable ? 'yes' : 'no'}</strong></div>
          <div>Largest exact minute delta: <strong>${validation.exactMinuteAuditAvailable ? `${validation.largestMinuteDeltaSec ?? '—'}s` : '—'}</strong></div>
        </div>
      </section>
      <section class="diag-card">
        <h3>Global +/- summary</h3>
        <div class="diag-list">
          <div>Players compared: <strong>${globalSummary.playersCompared ?? 0}</strong></div>
          <div>Players matching exactly: <strong>${globalSummary.playersMatchingExactly ?? 0}</strong></div>
          <div>Players mismatching: <strong>${globalSummary.playersMismatching ?? 0}</strong></div>
          <div>Max abs delta: <strong>${globalSummary.maxAbsDelta ?? 0}</strong></div>
        </div>
      </section>
      <section class="diag-card">
        <h3>Current lineup reconciliation</h3>
        <div class="diag-list">
          <div>Parsed home lineup: <code>${current.parsedHome.join(', ') || '—'}</code></div>
          <div>Box home lineup: <code>${current.boxHome.join(', ') || '—'}</code></div>
          <div>Parsed away lineup: <code>${current.parsedAway.join(', ') || '—'}</code></div>
          <div>Box away lineup: <code>${current.boxAway.join(', ') || '—'}</code></div>
        </div>
      </section>
      <section class="diag-card">
        <h3>Top +/- mismatches</h3>
        ${renderSimpleList(plusMinusAudit.slice(0, 12), (item) => `${escapeHtml(item.name)} · parsed ${item.parsedPlusMinus} vs box ${item.boxPlusMinus} · Δ ${item.delta > 0 ? '+' : ''}${item.delta}`)}
      </section>
      <section class="diag-card">
        <h3>Warnings</h3>
        ${renderSimpleList(diagnostics.warnings, (w) => w)}
      </section>
      <section class="diag-card">
        <h3>Reconciliation actions</h3>
        ${renderSimpleList(actions, (a) => `${a.type}: ${a.team} at P${a.period} ${a.clock}${a.possessionId ? ` · poss ${a.possessionId}` : ''}${a.phase ? ` · ${a.phase}` : ''}`)}
      </section>
      <section class="diag-card">
        <h3>Top possession blame scores</h3>
        ${renderSimpleList(blameScores.slice(0, 12), (item) => `${item.team} P${item.period} ${item.startClock}→${item.endClock} · score ${item.score} · ${item.implicatedCount} players · ${item.closeReason}${item.boundaryResolution ? ` · boundary ${item.boundaryResolution.phase}` : ''}`)}
      </section>
      <section class="diag-card diag-card-full">
        <h3>Possession contribution matrix</h3>
        <div class="table-card mini-table-card">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>P</th>
                <th>Window</th>
                <th>Team</th>
                <th>Net</th>
                <th>Trigger</th>
                <th>Close</th>
                <th>Implicated players</th>
              </tr>
            </thead>
            <tbody>
              ${contributionMatrix.slice(0, 20).map((item) => {
                const blame = (blameScores.find((row) => row.id === item.id)?.implicated || []).slice(0, 6);
                return `<tr>
                  <td>${item.id}</td>
                  <td>${item.period}</td>
                  <td>${item.startClock}→${item.endClock}</td>
                  <td>${item.team}</td>
                  <td>${item.net > 0 ? '+' : ''}${item.net}</td>
                  <td>${item.trigger}</td>
                  <td>${item.closeReason}</td>
                  <td>${blame.length ? blame.map((entry) => `${escapeHtml(entry.name)} (${entry.delta > 0 ? '+' : ''}${entry.delta})`).join(', ') : '—'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
      <section class="diag-card">
        <h3>Sub batches</h3>
        ${renderSimpleList((diagnostics.subBatches || []).slice(0, 16), (b) => `${b.team} P${b.period} ${b.clock}: out [${b.out.join(', ')}] in [${b.in.join(', ')}] → [${b.result.join(', ')}]${b.valid ? '' : ' INVALID'}`)}
      </section>
      <section class="diag-card">
        <h3>Canonical possessions</h3>
        ${renderSimpleList(possessions.slice(0, 16), (p) => `${p.team} P${p.period} ${p.startClock}→${p.endClock} · ${p.ptsFor}-${p.ptsAgainst} · ${p.closeReason}${p.counted ? '' : ' UNCOUNTED'}`)}
      </section>
      <section class="diag-card">
        <h3>Same-clock clusters</h3>
        ${renderSimpleList(clusters.slice(0, 16), (c) => `P${c.period} ${c.clock} · events ${c.events}${c.hasSubs ? ' · subs' : ''}${c.hasScoring ? ' · scoring' : ''}${c.isAdminOnly ? ' · admin' : ''}${c.hasSubs ? ` · pre ${c.preSubEventCount ?? 0} / post ${c.postSubEventCount ?? 0}` : ''}`)}
      </section>
      <section class="diag-card">
        <h3>Open possession</h3>
        ${diagnostics.openPossession ? `<div class="diag-list"><div>${diagnostics.openPossession.team} possession open since P${diagnostics.openPossession.period} ${diagnostics.openPossession.startClock}</div></div>` : '<div class="diag-list"><div>No open possession.</div></div>'}
      </section>
    </div>
  `;
}

function renderPayload() {
  if (!state.payload) return;
  buildSummary(state.payload);
  els.tables.innerHTML = buildTeamTable(state.payload.teams.away) + buildTeamTable(state.payload.teams.home);
  buildDiagnostics(state.payload);
}

async function loadScoreboard() {
  setStatus('Refreshing current NBA slate…');
  try {
    const data = await fetchJson('/api/scoreboard');
    state.games = data.games || [];
    renderGames();
  } catch (error) {
    setStatus(error.message, true);
  }
}

function selectedGameId() {
  const manual = els.manual.value.trim();
  return manual || els.select.value;
}

async function loadGame() {
  const gameId = selectedGameId();
  if (!gameId) {
    setStatus('Choose a game or enter a manual 10-digit game ID.', true);
    return;
  }

  setStatus(`Loading <strong>${gameId}</strong>…`);
  try {
    state.payload = await fetchJson(`/api/game?gameId=${encodeURIComponent(gameId)}`);
    renderPayload();
    const matchup = `${state.payload.teams.away.tricode} @ ${state.payload.teams.home.tricode}`;
    const trust = state.payload.diagnostics.validation?.trusted ? 'trusted' : state.payload.diagnostics.resolution.status;
    setStatus(`Loaded <strong>${matchup}</strong> · ${state.payload.meta.gameStatusText} · parser ${trust}`);
  } catch (error) {
    setStatus(error.message, true);
  }
}

els.refresh.addEventListener('click', loadScoreboard);
els.load.addEventListener('click', loadGame);
els.filter.addEventListener('input', renderPayload);

loadScoreboard();
