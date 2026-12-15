import { useId, useState, type CSSProperties, type PointerEvent } from "react";
import {
  ArrowUpRight,
  Boxes,
  ChevronRight,
  House,
  Layers,
  MessageSquare,
  Monitor,
  Plus,
  Wrench,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import "./OrbitSkyline.css";

export const ORBIT_ICON = "/icons/orbit-skyline.png";
const CITY = "/orbit-skyline/city.webp";
const RING = "/orbit-skyline/orbit.webp";

function Brand({
  subtitle = "Dein Entwickler-Distrikt für Villen, Missionen und Werkzeuge.",
}: {
  subtitle?: string;
}) {
  return (
    <header className="orbit-brand">
      <img src={ORBIT_ICON} width="68" height="68" alt="" />
      <div>
        <h1>Agenten-Villa</h1>
        <p>{subtitle}</p>
      </div>
    </header>
  );
}

export function OrbitNavigation() {
  const [path] = useLocation();
  const status = trpc.agent.status.useQuery(undefined, {
    staleTime: 30_000,
    retry: false,
  });
  if (["/login", "/register", "/forgot-password"].includes(path)) return null;
  const items = [
    { href: "/", name: "Stadt", Icon: House, active: path === "/" },
    {
      href: "/missions",
      name: "Missionen",
      Icon: MessageSquare,
      active: path === "/missions" || path === "/core/elite",
    },
    ...(status.data?.isAdmin
      ? [
          {
            href: "/core/dot",
            name: "DOT",
            Icon: Monitor,
            active: path === "/core/dot" || path === "/core/controller",
          },
        ]
      : []),
    {
      href: "/tools",
      name: "Tools",
      Icon: Boxes,
      active: path === "/tools" || path === "/android/files",
    },
  ];
  return (
    <nav className="orbit-nav" aria-label="Hauptnavigation">
      {items.map(({ href, name, Icon, active }) => (
        <Link key={href} href={href} aria-current={active ? "page" : undefined}>
          <Icon size={20} aria-hidden="true" />
          <span>{name}</span>
        </Link>
      ))}
    </nav>
  );
}

function QuickLink({
  href,
  name,
  body,
  Icon,
}: {
  href: string;
  name: string;
  body: string;
  Icon: typeof Layers;
}) {
  return (
    <Link href={href} className="orbit-quick">
      <Icon aria-hidden="true" size={27} />
      <span>
        <strong>{name}</strong>
        <small>{body}</small>
      </span>
      <ChevronRight aria-hidden="true" size={20} />
    </Link>
  );
}

export default function OrbitSkyline() {
  const villasQuery = trpc.villa.list.useQuery(undefined, {
    refetchOnWindowFocus: true,
  });
  const status = trpc.agent.status.useQuery(undefined, {
    staleTime: 30_000,
    retry: false,
  });
  const [chosen, setChosen] = useState<number | null>(null);
  const [motion, setMotion] = useState({ x: 0, y: 0 });
  const villas = (villasQuery.data ?? []).filter(villa => !villa.archivedAt);
  const villa = villas.find(item => item.id === chosen) ?? villas[0];
  const runningQuery = trpc.run.list.useQuery(
    { villaId: villa?.id, limit: 6 },
    {
      enabled: Boolean(villa && !villasQuery.isError),
      refetchInterval: 30_000,
      retry: false,
    }
  );
  const running = Boolean(
    !runningQuery.isError &&
    runningQuery.data?.some(
      r => r.villaId === villa?.id && r.status === "running"
    )
  );
  const selection = Math.max(
    0,
    villas.findIndex(v => v.id === villa?.id)
  );
  const scalePosition = villa
    ? ((selection % 3) - 1) * 2.8 + (selection === 0 ? 2.8 : 0)
    : 0;
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (
      e.pointerType !== "mouse" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const rect = e.currentTarget.getBoundingClientRect();
    setMotion({
      x: (e.clientX - rect.left - rect.width / 2) / 34,
      y: (e.clientY - rect.top - rect.height / 2) / 34,
    });
  };
  const helper = villasQuery.isPending
    ? "Villen werden geladen …"
    : villasQuery.isError
      ? "Villen konnten nicht geladen werden"
      : villa
        ? villa.name
        : "Noch keine aktive Villa";
  const villaPath = villa
    ? `/missions?villaId=${villa.id}`
    : "/missions?view=villas";
  return (
    <main className="orbit-home">
      <Brand />
      <div
        className="orbit-city"
        data-running={running ? "true" : "false"}
        style={
          {
            "--orbit-x": `${motion.x}px`,
            "--orbit-y": `${motion.y}px`,
            "--orbit-villa-offset": `${scalePosition}%`,
          } as CSSProperties
        }
        onPointerMove={onPointerMove}
        onPointerLeave={() => setMotion({ x: 0, y: 0 })}
      >
        <img
          className="orbit-city-image"
          src={CITY}
          alt=""
          width="1280"
          height="960"
          fetchPriority="high"
        />
        {villa && (
          <img
            className="orbit-ring-image"
            src={RING}
            alt=""
            width="850"
            height="638"
          />
        )}
        <div className="orbit-city-label" role="status">
          {villa && (
            <small>{running ? "Testlauf läuft" : "Ausgewählte Villa"}</small>
          )}
          <span>{helper}</span>
        </div>
      </div>
      <div className="orbit-home-actions">
        {villasQuery.isError ? (
          <button
            className="orbit-action"
            type="button"
            onClick={() => void villasQuery.refetch()}
          >
            Erneut laden
          </button>
        ) : (
          <Link className="orbit-action" href={villaPath}>
            {villa ? (
              <House size={23} aria-hidden="true" />
            ) : (
              <Plus size={23} aria-hidden="true" />
            )}
            {villa ? "Villa öffnen" : "Villen öffnen"}
          </Link>
        )}
        <QuickLink
          href={status.data?.isAdmin ? "/core/dot#dot-builds" : "/tools#builds"}
          name="Builds"
          body="Web und Android"
          Icon={Layers}
        />
        <QuickLink
          href={villaPath}
          name="Missions-Chat"
          body="Aufträge und Antworten deiner Villa"
          Icon={MessageSquare}
        />
        {villas.length > 1 && (
          <section className="orbit-villa-list" aria-label="Villa auswählen">
            <h2>Meine Villen</h2>
            <div className="orbit-villa-buttons">
              {villas.map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === villa?.id}
                  onClick={() => setChosen(item.id)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export function OrbitTools() {
  const packQuery = trpc.agent.packs.useQuery(undefined, { staleTime: 60_000 });
  const status = trpc.agent.status.useQuery(undefined, {
    staleTime: 30_000,
    retry: false,
  });
  const buildId = useId();
  return (
    <main className="orbit-home orbit-tools">
      <Brand subtitle="Werkzeuge und freigegebene Funktionen im Überblick." />
      <div className="orbit-home-actions">
        <section id="builds" aria-labelledby={buildId} className="orbit-packs">
          <h2 id={buildId}>Builds</h2>
          {status.data?.isAdmin ? (
            <Link href="/core/dot#dot-builds" className="orbit-standalone-link">
              Web- &amp; Android-Builds öffnen{" "}
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          ) : (
            <p>
              Build-Nachweise sind für Administratoren im DOT-Workspace
              verfügbar.
            </p>
          )}
        </section>
        <section className="orbit-packs" aria-label="Werkzeugkatalog">
          <h2>
            <Wrench size={19} aria-hidden="true" /> Werkzeugkatalog
          </h2>
          {packQuery.isPending && <p role="status">Packs werden geladen …</p>}
          {packQuery.isError && (
            <p role="alert">
              Katalog nicht erreichbar.{" "}
              <button onClick={() => void packQuery.refetch()}>
                Erneut laden
              </button>
            </p>
          )}
          {packQuery.isSuccess && !packQuery.data.length && (
            <p>Keine Packs vorhanden.</p>
          )}
          {packQuery.data?.map(pack => (
            <details key={pack.id}>
              <summary>
                {pack.name}
                {pack.administratorOnly && <small>Admin</small>}
              </summary>
              <p>{pack.purpose}</p>
              <strong>Berechtigungen</strong>
              <ul>
                {pack.permissions.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <strong>Grenzen</strong>
              <ul>
                {pack.limits.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      </div>
    </main>
  );
}
