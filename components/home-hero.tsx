"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";

import { SiteLogo } from "@/components/site-logo";
import { fadeUp, staggerContainer, spring } from "@/lib/animations";

const statTiles = [
  { index: "01", title: "Live IPL auction rooms", desc: "Create a private room, share a code with your group, and run the live IPL player auction together." },
  { index: "02", title: "Fantasy squad building", desc: "Bid on IPL players, manage your purse, and build the fantasy team you want for the season." },
  { index: "03", title: "Real-time results", desc: "Track every sold player, squad composition, purse standings, and final results in one place." },
];

export function HomeHero() {
  const reduced = useReducedMotion();

  return (
    <main className="shell">
      <motion.div
        className="nav"
        initial={reduced ? undefined : { opacity: 0, y: -10 }}
        animate={reduced ? undefined : { opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="brand"><SiteLogo suffix="Fantasy IPL" /></div>
        <div className="button-row">
          <motion.div whileHover={reduced ? undefined : { scale: 1.02 }} whileTap={reduced ? undefined : { scale: 0.98 }} transition={spring.snappy}>
            <Link className="button ghost" href="/login">Sign in</Link>
          </motion.div>
          <motion.div whileHover={reduced ? undefined : { scale: 1.02 }} whileTap={reduced ? undefined : { scale: 0.98 }} transition={spring.snappy}>
            <Link className="button ghost" href="/signup">Create account</Link>
          </motion.div>
          <motion.div whileHover={reduced ? undefined : { scale: 1.02, y: -1 }} whileTap={reduced ? undefined : { scale: 0.98 }} transition={spring.snappy}>
            <Link className="button" href="/lobby">Open lobby</Link>
          </motion.div>
        </div>
      </motion.div>

      <motion.section
        className="hero"
        variants={reduced ? undefined : staggerContainer(0.1, 0.08)}
        initial={reduced ? undefined : "hidden"}
        animate={reduced ? undefined : "visible"}
      >
        <motion.div
          variants={reduced ? undefined : fadeUp}
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}
        >
          <span className="eyebrow">00 // Fantasy IPL Auction Game</span>
          <span className="mono subtle" style={{ fontSize: "0.75rem", letterSpacing: "0.14em", textTransform: "uppercase" }}>
            Season 2026 • Real-time engine
          </span>
        </motion.div>
        <motion.h1 variants={reduced ? undefined : fadeUp}>
          Build your fantasy IPL team through live player auctions.
        </motion.h1>
        <motion.p className="subtle" style={{ maxWidth: "68ch" }} variants={reduced ? undefined : fadeUp}>
          SFL — St. Thomas Fantasy League — is a live fantasy IPL auction
          platform. Create a private room, invite your group, bid on real IPL
          players, manage your purse, and shape the squad you want. Points are
          scored based on real match performance after the IPL season begins.
        </motion.p>

        <motion.div
          className="stats-strip"
          variants={reduced ? undefined : staggerContainer(0.1, 0.3)}
        >
          {statTiles.map(({ index, title, desc }) => (
            <motion.div
              key={title}
              className="stat-tile"
              variants={reduced ? undefined : fadeUp}
            >
              <span className="mono" style={{ fontSize: "0.72rem", color: "var(--primary)", letterSpacing: "0.14em", marginBottom: "0.45rem", fontWeight: 700 }}>
                {index} —
              </span>
              <strong>{title}</strong>
              {desc}
            </motion.div>
          ))}
        </motion.div>
      </motion.section>
    </main>
  );
}
