import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BellRing,
  BrainCircuit,
  Droplets,
  FileText,
  MapPin,
  Radar,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import { WaterParticles3D } from '../components/WaterParticles3D';
import { AnimatedCounter } from '../components/AnimatedCounter';

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.6, ease: 'easeOut' },
  }),
};

export function LandingPage() {
  const workflowSteps = [
    {
      step: '01',
      title: 'Multi-Source Ingestion',
      desc: 'Unifies simulated river sensor telemetry, lab CSV uploads, rainfall, dam release, and satellite observation records.',
      icon: Radar,
    },
    {
      step: '02',
      title: 'AI Anomaly & Risk Engine',
      desc: 'Isolation Forest flags unusual baseline deviations while Random Forest classifies 4-tier contamination severity.',
      icon: BrainCircuit,
    },
    {
      step: '03',
      title: 'Downstream Flow Modeling',
      desc: '1D advection-dilution river model estimates plume velocity, arrival windows, and intake exposure.',
      icon: Waves,
    },
    {
      step: '04',
      title: 'Early Warning & Action',
      desc: 'Generates deduplicated town alerts, plain-English AI briefings, and downloadable PDF incident reports.',
      icon: BellRing,
    },
  ];

  const capabilities = [
    {
      title: 'Isolation Forest Anomaly Detection',
      desc: 'Trained on normal baseline river readings across Dissolved Oxygen, Turbidity, pH, Temperature, and Conductivity.',
      badge: 'Model A · Unsupervised',
    },
    {
      title: 'Random Forest Risk Classification',
      desc: 'Distinguishes isolated sensor drift from confirmed Low, Moderate, High, and Critical contamination signatures.',
      badge: 'Model B · Supervised',
    },
    {
      title: 'Physically Interpretable Propagation',
      desc: 'Models river segment distances, rainfall runoff, and dam release flow rates with ±18% arrival uncertainty.',
      badge: 'Hydro-Flow Engine',
    },
  ];

  return (
    <div className="relative overflow-hidden">
      {/* HERO SECTION */}
      <section className="relative min-h-[88vh] flex items-center border-b border-cyan-500/15 bg-gradient-to-b from-[#030712] via-[#061128] to-[#030712]">
        <WaterParticles3D />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.14),transparent_60%)]"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-[1360px] px-6 py-20 lg:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <motion.div
                initial="hidden"
                animate="visible"
                custom={0}
                variants={fadeUp}
                className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-cyan-300"
              >
                <span className="h-2 w-2 rounded-full bg-cyan-400 animate-ping" />
                National Hackathon Prototype · Environmental Intelligence
              </motion.div>

              <motion.h1
                initial="hidden"
                animate="visible"
                custom={1}
                variants={fadeUp}
                className="text-4xl font-extrabold tracking-tight text-white sm:text-6xl lg:text-7xl leading-[1.06]"
              >
                Predict Pollution.{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-blue-500 bg-clip-text text-transparent">
                  Protect Communities.
                </span>
              </motion.h1>

              <motion.p
                initial="hidden"
                animate="visible"
                custom={2}
                variants={fadeUp}
                className="max-w-2xl text-base text-slate-300 sm:text-lg leading-relaxed"
              >
                RiverGuard AI is an integrated early-warning command centre that
                fuses sensor networks, machine learning anomaly detection, and
                hydrological downstream modeling to warn municipal drinking-water
                intakes hours before contamination arrives.
              </motion.p>

              <motion.div
                initial="hidden"
                animate="visible"
                custom={3}
                variants={fadeUp}
                className="flex flex-wrap items-center gap-4 pt-2"
              >
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-600 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
                >
                  Explore Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/downstream"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-slate-900/70 px-6 py-3.5 text-sm font-semibold text-cyan-200 backdrop-blur-md transition hover:bg-slate-800/80"
                >
                  Run Downstream Simulation
                </Link>
              </motion.div>
            </div>

            {/* Hero Glassmorphic Telemetry Preview */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.25 }}
              className="lg:col-span-5"
            >
              <div className="glass-panel rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-5 w-5 text-cyan-400" />
                    <span className="text-sm font-semibold text-white">
                      Aurelia Basin Network (DEMO)
                    </span>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    12 Stations Active
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3.5">
                    <div className="text-xs text-slate-400">River Corridor</div>
                    <div className="mt-1 text-2xl font-bold text-white">
                      <AnimatedCounter value={110} suffix=" km" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3.5">
                    <div className="text-xs text-slate-400">Protected Towns</div>
                    <div className="mt-1 text-2xl font-bold text-cyan-300">
                      <AnimatedCounter value={5} suffix=" Intakes" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3.5">
                    <div className="text-xs text-slate-400">ML Models</div>
                    <div className="mt-1 text-lg font-bold text-sky-300">
                      IF + RF
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3.5">
                    <div className="text-xs text-slate-400">Early Warning</div>
                    <div className="mt-1 text-lg font-bold text-emerald-300">
                      Real-Time
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-3.5 text-xs text-slate-300 leading-relaxed">
                  <span className="font-semibold text-cyan-300">Transparent Prototype:</span>{' '}
                  All stations, town intakes, and sensor streams on this platform use
                  reproducible simulated demo data clearly labeled throughout the UI.
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-[1360px] px-6 py-20">
        <div className="mb-12 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            End-to-End Architecture
          </p>
          <h2 className="mt-2 text-3xl font-bold text-white sm:text-4xl">
            How RiverGuard AI Works
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {workflowSteps.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.1, duration: 0.5 }}
                className="glass-panel rounded-2xl p-6 flex flex-col justify-between hover:border-cyan-400/40 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-mono text-xs font-bold text-cyan-400">
                      STEP {item.step}
                    </span>
                    <div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-300">
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                  <h3 className="text-lg font-semibold text-white mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* AI CAPABILITIES & MONITORING NETWORK */}
      <section className="border-y border-slate-800/80 bg-[#050b1a]/80 py-20">
        <div className="mx-auto max-w-[1360px] px-6">
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
                Explainable Machine Learning
              </p>
              <h2 className="text-3xl font-bold text-white">
                AI Capabilities Built for Authorities
              </h2>
              <p className="text-slate-400 text-sm leading-relaxed">
                Instead of black-box guesses, RiverGuard AI separates unsupervised
                anomaly detection from supervised contamination risk classification,
                and pairs both with a physically interpretable river-flow propagation
                equation.
              </p>
              <div className="pt-2 flex flex-wrap gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5">
                  <Droplets className="h-3.5 w-3.5 text-cyan-400" /> 5 Core Water Parameters
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5">
                  <MapPin className="h-3.5 w-3.5 text-cyan-400" /> 12 Stations · 5 Towns
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5">
                  <FileText className="h-3.5 w-3.5 text-cyan-400" /> PDF Incident Reports
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 grid gap-4">
              {capabilities.map((cap) => (
                <div
                  key={cap.title}
                  className="glass-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                      {cap.badge}
                    </span>
                    <h3 className="mt-1 text-base font-semibold text-white">
                      {cap.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">{cap.desc}</p>
                  </div>
                  <ShieldCheck className="h-8 w-8 shrink-0 text-cyan-400/70" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* STATISTICS & CTA FOOTER */}
      <section className="mx-auto max-w-[1360px] px-6 py-20">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-16">
          {[
            { label: 'Monitoring Stations', value: 12, suffix: '' },
            { label: 'Downstream Towns', value: 5, suffix: '' },
            { label: 'Population Covered (Demo)', value: 437, suffix: 'K+' },
            { label: 'Water Quality Metrics', value: 5, suffix: ' Live' },
          ].map((stat) => (
            <div key={stat.label} className="glass-panel rounded-2xl p-6 text-center">
              <div className="text-3xl font-extrabold text-cyan-300">
                <AnimatedCounter value={stat.value} suffix={stat.suffix} />
              </div>
              <div className="mt-1 text-xs uppercase tracking-wider text-slate-400">
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        <footer className="border-t border-slate-800/80 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-300">RIVERGUARD AI</span> —
            National Hackathon Prototype · Fictional Demo Basin (Aurelia River)
          </div>
          <div>
            Simulated environmental &amp; sensor data for demonstration purposes only.
          </div>
        </footer>
      </section>
    </div>
  );
}
