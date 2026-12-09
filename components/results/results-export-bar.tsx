"use client";

import { scorePlayer } from "@/lib/domain/scoring";
import type { ResultsSnapshot } from "@/lib/domain/types";
import { downloadPngFromSvg, downloadSimplePdf, downloadTablePdf } from "@/lib/utils/report-export";
import { ExportButton } from "@/components/ui/export-button";

const LEADERBOARD_COLS = [
  { key: "rank", header: "Rank" },
  { key: "teamName", header: "Team" },
  { key: "totalPoints", header: "Total Points" },
];

const PLAYERS_COLS = [
  { key: "playerName", header: "Player" },
  { key: "team", header: "Team" },
  { key: "role", header: "Role" },
  { key: "points", header: "Points" },
];

export function ResultsExportBar({ snapshot }: { snapshot: ResultsSnapshot }) {
  const teamById = new Map(snapshot.teams.map((team) => [team.id, team]));

  function getLeaderboardRows() {
    return snapshot.leaderboard.map((teamScore, index) => ({
      rank: index + 1,
      teamName: teamScore.teamName,
      totalPoints: teamScore.totalPoints,
    }));
  }

  function getPlayerRows() {
    return snapshot.squads
      .map((entry) => ({
        playerName: entry.player?.name ?? "Unknown",
        team: teamById.get(entry.teamId)?.name ?? "",
        role: entry.player?.role ?? "",
        points: entry.player ? scorePlayer(entry.player) : 0,
      }))
      .sort((left, right) => right.points - left.points || left.playerName.localeCompare(right.playerName));
  }

  function getTeamPlayerSheets() {
    return snapshot.leaderboard.map((teamScore, teamIndex) => {
      const team = snapshot.teams.find((entry) => entry.id === teamScore.teamId);
      if (!team) return null;
      const players = snapshot.squads
        .filter((entry) => entry.teamId === team.id)
        .map((entry) => ({
          name: entry.player?.name ?? "Unknown player",
          role: entry.player?.role ?? "Player",
          points: entry.player ? scorePlayer(entry.player) : 0,
        }))
        .sort((left, right) => right.points - left.points || left.name.localeCompare(right.name));

      return {
        team,
        rank: teamIndex + 1,
        players,
      };
    }).filter(Boolean) as Array<{
      team: (typeof snapshot.teams)[number];
      rank: number;
      players: Array<{ name: string; role: string; points: number }>;
    }>;
  }

  function buildLeaderboardSvg(vertical = false) {
    const rows = snapshot.leaderboard;
    const width = vertical ? 760 : 1200;
    const headerHeight = vertical ? 140 : 120;
    const rowHeight = vertical ? 86 : 74;
    const height = headerHeight + rows.length * rowHeight + 40;

    const rowMarkup = rows
      .map((team, index) => {
        const y = headerHeight + index * rowHeight;
        const badgeX = vertical ? width - 180 : width - 220;
        const badgeWidth = vertical ? 120 : 150;
        const badgeTextX = badgeX + badgeWidth / 2;
        return `
          <rect x="36" y="${y}" width="${width - 72}" height="58" rx="4" fill="#101010" stroke="#2a2a2a" />
          <rect x="56" y="${y + 11}" width="36" height="36" rx="2" fill="rgba(255,90,0,0.16)" stroke="rgba(255,90,0,0.45)" />
          <text x="74" y="${y + 36}" text-anchor="middle" font-size="19" font-weight="800" fill="#ff7a2f">${index + 1}</text>
          <text x="110" y="${y + 35}" font-size="${vertical ? 22 : 25}" font-weight="700" fill="#f5f3ee">${team.teamName}</text>
          <rect x="${badgeX}" y="${y + 11}" width="${badgeWidth}" height="36" rx="2" fill="#ff5a00" />
          <text x="${badgeTextX}" y="${y + 35}" text-anchor="middle" font-size="${vertical ? 18 : 22}" font-weight="800" fill="#070707">${team.totalPoints} pts</text>
        `;
      })
      .join("");

    return {
      width,
      height,
      svg: `
        <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
          <rect width="100%" height="100%" fill="#070707" />
          <rect x="0" y="0" width="${width}" height="4" fill="#ff5a00" />
          <text x="36" y="56" font-size="18" font-weight="700" letter-spacing="3" fill="#ff5a00">SFL // RESULTS</text>
          <text x="36" y="${vertical ? 100 : 92}" font-size="${vertical ? 34 : 40}" font-weight="800" fill="#f5f3ee">Team Rankings</text>
          ${rowMarkup}
        </svg>
      `,
    };
  }

  async function handleLeaderboardImage() {
    const { svg, width, height } = buildLeaderboardSvg();
    await downloadPngFromSvg(svg, `${snapshot.room.name}-team-rankings.png`, width, height);
  }

  async function handleLeaderboardImageVertical() {
    const { svg, width, height } = buildLeaderboardSvg(true);
    await downloadPngFromSvg(svg, `${snapshot.room.name}-team-rankings-mobile.png`, width, height);
  }

  function handleLeaderboardPdf() {
    const lines = snapshot.leaderboard.map(
      (team, index) => `#${index + 1}  ${team.teamName}  |  ${team.totalPoints} pts`,
    );
    downloadSimplePdf(
      `${snapshot.room.name}-team-rankings.pdf`,
      `${snapshot.room.name} - Team Rankings`,
      lines,
    );
  }

  function handleTeamPlayersPdf() {
    const topPlayers = snapshot.squads
      .map((entry) => ({
        playerName: entry.player?.name ?? "Unknown player",
        teamName: teamById.get(entry.teamId)?.name ?? "Unknown team",
        points: entry.player ? scorePlayer(entry.player) : 0,
        role: entry.player?.role ?? "Player",
      }))
      .sort((left, right) => right.points - left.points || left.playerName.localeCompare(right.playerName))
      .slice(0, 15);
    const sections = [
      {
        title: "Top 15 Players",
        subtitle: "Highest fantasy scores across the room",
        columns: [
          { key: "rank", label: "#", width: 36, align: "center" as const },
          { key: "playerName", label: "Player", width: 226 },
          { key: "teamName", label: "Team", width: 163 },
          { key: "points", label: "Points", width: 90, align: "center" as const },
        ],
        rows: topPlayers.map((player, index) => ({
          rank: index + 1,
          playerName: player.playerName,
          teamName: player.teamName,
          points: player.points,
        })),
      },
      ...getTeamPlayerSheets().map(({ team, rank, players }) => ({
        title: `#${rank} ${team.name}`,
        subtitle: `${players.length} players - ${snapshot.leaderboard[rank - 1]?.totalPoints ?? 0} points`,
        startOnNewPage: true,
        columns: [
          { key: "rank", label: "#", width: 36, align: "center" as const },
          { key: "name", label: "Player", width: 250 },
          { key: "points", label: "Points", width: 105, align: "center" as const },
          { key: "role", label: "Position", width: 160 },
        ],
        rows: players.map((player, index) => ({
          rank: index + 1,
          name: player.name,
          points: player.points,
          role: player.role,
        })),
      })),
    ];

    downloadTablePdf(
      `${snapshot.room.name}-team-player-points.pdf`,
      `${snapshot.room.name} - Team Player Points`,
      sections,
    );
  }

  return (
    <div className="results-export-bar">
      <ExportButton
        getData={getLeaderboardRows}
        columns={LEADERBOARD_COLS}
        filename={`${snapshot.room.name}-leaderboard`}
        label="Leaderboard"
      />
      <ExportButton
        getData={getPlayerRows}
        columns={PLAYERS_COLS}
        filename={`${snapshot.room.name}-players`}
        label="Player scores"
      />
      <button className="btn-sm" onClick={() => void handleLeaderboardImage()} type="button">
        Rankings image
      </button>
      <button className="btn-sm" onClick={() => void handleLeaderboardImageVertical()} type="button">
        Rankings image mobile
      </button>
      <button className="btn-sm" onClick={handleLeaderboardPdf} type="button">
        Rankings PDF
      </button>
      <button className="btn-sm" onClick={handleTeamPlayersPdf} type="button">
        Team player PDF
      </button>
    </div>
  );
}
