"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";
import Link from "next/link";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { LogoutButton } from "@/features/auth/components/LogoutButton";
import { LogoMark } from "@/components/ui/LogoMark";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { useInboxUnreadCount } from "@/features/inbox/store";
import {
  openTaskCount,
  setCreateBoardOpen,
  teamBoardId,
  useBoards,
  useServerTeamBoards,
} from "@/features/planner/boards";
import { CreateBoardDialog } from "@/features/planner/components/CreateBoardDialog";
import { setCreateCircleOpen, useCircles } from "@/features/circle/circles";
import { isCollabCompleted, useOwnedCollabs } from "@/features/planner/collab-status";
import { setMobileNav, useMobileNavOpen } from "./mobile-nav";
import {
  CURRENT_USER,
  DEFAULT_ACTIVE_ID,
  NAV_SECTIONS,
  type NavChild,
  type NavItem,
  type NavSection,
} from "./nav";
import { useSessionUser } from "@/features/auth/store";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import type { DictKey } from "@/lib/i18n/dictionary";

// P1-E #28 / P1-C #21: the sidebar no longer uses GSAP — the hover
// background, chevron rotation, and section accordion are pure CSS
// transitions (globals.css), so they run on the compositor where
// possible and are fully respected by prefers-reduced-motion. GSAP's
// only remaining job is moving the active pill (its Y/height follow
// the row's layout box — a genuinely JS-positioned element).
//
// The sidebar itself collapses to a 76px icon rail (user request,
// 2026-10-13): the width animates on a 300ms Apple-style ease,
// labels clip away via max-width + opacity, and icon-only rows get
// hover tooltips. The preference persists in localStorage and
// Ctrl/Cmd+B toggles it. The stored value is applied in a layout
// effect, before first paint: AppShell is rendered per page, so
// the sidebar remounts on every navigation — a post-paint read
// would flash the expanded rail, then replay the collapse
// animation on each page change.

const NAV_LABEL_KEYS: Record<string, DictKey> = {
  feeds: "nav.feeds",
  tasks: "nav.tasks",
  collaborations: "nav.collaborations",
  circle: "nav.circle",
  inbox: "nav.inbox",
  "my-collab": "nav.myCollaborations",
  admin: "nav.admin",
  settings: "nav.setting",
};

const SECTION_TITLE_KEYS: Record<string, DictKey> = {
  dashboard: "nav.sectionDashboard",
  tools: "nav.sectionTools",
};

const RAIL_STORAGE_KEY = "uf-sidebar-mini";
const RAIL_WIDTH = 76;

/** Panel glyph for the rail toggle — the pictogram the user
 * picked: a rounded rect with a left panel and a content dash.
 * Drawn inline; boxicons has no sidebar glyph. */
function SidebarPanelIcon({ className }: { className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <line x1="9.5" y1="4.5" x2="9.5" y2="19.5" />
      <line x1="5.8" y1="12" x2="7.7" y2="12" strokeWidth="2.2" />
    </svg>
  );
}

/** First initials of a circle title, e.g. "BFF Team" -> "BT"
 * (the same tile the old Circle rail showed). */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** The submenu tree as ONE SVG path: a vertical spine plus a
 * quarter-circle elbow per row, all in a single <path> so there
 * is no seam where a separate spine and stub meet. Row centres
 * are measured from the DOM (rows can differ in height) and a
 * ResizeObserver re-measures when they change. The stroke is
 * 2px so the tree reads clearly. */
function SubmenuTree({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [centers, setCenters] = useState<number[]>([]);

  const measure = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const next: number[] = [];
    for (const child of Array.from(el.children)) {
      // The svg itself is a child too; only the row divs count.
      if (child.tagName !== "DIV") continue;
      const row = child as HTMLElement;
      next.push(row.offsetTop + row.offsetHeight / 2);
    }
    setCenters((prev) =>
      prev.length === next.length &&
      prev.every((v, i) => Math.abs(v - next[i]) < 0.5)
        ? prev
        : next,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const d = useMemo(() => {
    if (centers.length === 0) return "";
    const r = 10;
    const yFirst = centers[0];
    const yLast = centers[centers.length - 1];
    // Spine from the first elbow's top down to where the last
    // elbow starts curving — the vertical line ends at the last
    // row's curve, it never runs past it.
    let s = `M 0 ${yFirst - r} V ${yLast - r}`;
    // One elbow per row: down the spine, quarter-circle right,
    // then straight into the row's tile/dot (content starts at x=20).
    for (const y of centers) {
      s += ` M 0 ${y - r} Q 0 ${y} ${r} ${y} L 20 ${y}`;
    }
    return s;
  }, [centers]);

  return (
    <div
      ref={containerRef}
      className="relative mt-1 ml-[13px] flex flex-col pl-3"
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-full w-full"
        style={{ overflow: "visible" }}
      >
        <path
          d={d}
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          style={{ stroke: "var(--color-line)" }}
        />
      </svg>
      {children}
    </div>
  );
}

type RegisterRef<T> = (id: string, el: T | null) => void;

/** When the last rail tooltip closed — a glide reuses a short delay. */
let lastTipClosedAt = 0;

interface NavRowProps {
  item: NavItem;
  active: boolean;
  badge?: number;
  mini?: boolean;
  animate?: boolean;
  onSelect: (id: string) => void;
  registerRef: RegisterRef<HTMLElement>;
  expandable?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

function NavRow({ item, active, badge, mini, animate, onSelect, registerRef, expandable, expanded, onToggleExpand }: NavRowProps) {
  const { t } = useLanguage();
  const labelKey = NAV_LABEL_KEYS[item.id];
  const label = labelKey ? t(labelKey) : item.label;
  // Items with an href are real <Link> anchors — Next.js prefetches the
  // destination route shell on hover/appearance, so slow compiles no longer
  // flash the wrong skeleton first (button + router.push had no prefetch).
  // href-less items stay buttons. Either element is registered to the pill.
  // Rail tooltip state. The tooltip is portaled to <body>:
  // section rows live inside the accordion's .acc-inner, which
  // clips overflow — an in-flow tooltip can never escape the
  // sidebar from there. Only the footer rows (outside any
  // accordion) ever showed one; that asymmetry was the bug.
  const [tipPos, setTipPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [tipOpen, setTipOpen] = useState(false);
  const tipTimer = useRef<number | undefined>(undefined);
  const tipExitTimer = useRef<number | undefined>(undefined);
  const showTip = (el: HTMLElement) => {
    if (!mini) return;
    window.clearTimeout(tipTimer.current);
    window.clearTimeout(tipExitTimer.current);
    const open = () => {
      const r = el.getBoundingClientRect();
      setTipPos({ x: r.right + 12, y: r.top + r.height / 2 });
    };
    // Cold hover waits out the intent delay; gliding between
    // rows keeps only a breath of it — but the open ANIMATION
    // plays on every row (the user glides the rail top-to-bottom
    // and wants to see it each time; an earlier instant-neighbour
    // shortcut suppressed exactly that).
    const gliding = Date.now() - lastTipClosedAt < 600;
    tipTimer.current = window.setTimeout(open, gliding ? 70 : 300);
  };
  const hideTip = () => {
    window.clearTimeout(tipTimer.current);
    setTipOpen(false);
    lastTipClosedAt = Date.now();
    window.clearTimeout(tipExitTimer.current);
    tipExitTimer.current = window.setTimeout(() => setTipPos(null), 155);
  };
  // Flip to the open style one frame AFTER the tooltip mounts in
  // its closed style — effects run post-commit, so the transition
  // always gets a real starting point.
  useEffect(() => {
    if (!tipPos) return;
    const raf = requestAnimationFrame(() => setTipOpen(true));
    return () => cancelAnimationFrame(raf);
  }, [tipPos]);

  useEffect(
    () => () => {
      window.clearTimeout(tipTimer.current);
      window.clearTimeout(tipExitTimer.current);
    },
    [],
  );
  const tipHandlers = {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) =>
      showTip(e.currentTarget),
    onMouseLeave: hideTip,
    onFocus: (e: React.FocusEvent<HTMLElement>) =>
      showTip(e.currentTarget),
    onBlur: hideTip,
  };

  const className = clsx(
    "group relative z-10 flex w-full cursor-pointer items-center gap-1 rounded-md py-2 text-left",
    mini ? "pr-0 pl-4" : "px-1",
    animate &&
      "transition-[padding] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none",
    !active && "nav-row-hoverable"
  );

  const inner = (
    <>
      <span className="relative flex size-5 shrink-0 items-center justify-center">
        <Icon
          name={item.icon}
          size={20}
          className={(active ? "text-ink" : "text-muted") + " leading-none"}
        />
        {/* Mini rail: the unread count becomes a dot badge on the icon */}
        {mini && badge !== undefined && badge > 0 && (
          <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-badge px-1 text-[9px] font-semibold text-white">
            {badge}
          </span>
        )}
      </span>
      <span
        className={clsx(
          "overflow-hidden text-xs leading-5 font-medium whitespace-nowrap",
          animate &&
            "transition-[max-width,opacity] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none",
          active ? "text-ink" : "text-muted",
          mini ? "max-w-0 opacity-0" : "max-w-[140px] opacity-100"
        )}
      >
        {label}
      </span>
      {/* Badge renders in every state: normal, hover, active */}
      {!mini && badge !== undefined && badge > 0 && (
        <Badge count={badge} tone="danger" className="ml-auto" />
      )}
      {/* Submenu chevron: toggles the item's child list
          without navigating; the row itself stays the link. */}
      {!mini && expandable && (
        <span
          role="button"
          aria-label={expanded ? "Collapse submenu" : "Expand submenu"}
          aria-expanded={expanded}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleExpand?.();
          }}
          className={
            "chevron-rot inline-flex shrink-0 cursor-pointer items-center justify-center rounded-sm p-0.5 text-muted " +
            (badge !== undefined && badge > 0 ? "ml-1" : "ml-auto") +
            (expanded ? " rotate-0" : " -rotate-90")
          }
        >
          <Icon name="chevron-down" size={16} className="leading-none" />
        </span>
      )}
      {/* Tooltip — only on the icon rail; portaled so the
          accordion's overflow clip cannot eat it (see showTip). */}
      {mini &&
        tipPos &&
        createPortal(
          <span
            aria-hidden="true"
            data-open={tipOpen}
            style={{ left: tipPos.x, top: tipPos.y }}
            className="uf-tip pointer-events-none fixed z-[100] -translate-y-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface shadow-lg"
          >
            {label}
            {badge !== undefined && badge > 0 ? ` (${badge})` : ""}
          </span>,
          document.body,
        )}
    </>
  );

  if (item.href && item.hard) {
    return (
      <a
        href={item.href}
        ref={(el) => {
          registerRef(item.id, el);
        }}
        onClick={() => {
          onSelect(item.id);
        }}
        {...tipHandlers}
        className={className}
        aria-current={active ? "page" : undefined}
        aria-label={mini ? label : undefined}
      >
        {inner}
      </a>
    );
  }

  if (item.href) {
    return (
      <Link
        href={item.href}
        ref={(el) => {
          registerRef(item.id, el);
        }}
        onClick={() => {
          onSelect(item.id);
        }}
        // P1-E #28: hover background is the CSS `.nav-row-hoverable`
        // transition (was a GSAP backgroundColor tween, off-GPU). Only
        // non-active rows get the hover wash — the active row is pinned
        // under the pill.
        {...tipHandlers}
        className={className}
        aria-current={active ? "page" : undefined}
        aria-label={mini ? label : undefined}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      ref={(el) => {
        registerRef(item.id, el);
      }}
      onClick={() => {
        onSelect(item.id);
      }}
      {...tipHandlers}
      className={className}
      aria-current={active ? "page" : undefined}
      aria-label={mini ? label : undefined}
    >
      {inner}
    </button>
  );
}

interface NavSectionBlockProps {
  section: NavSection;
  activeId: string;
  collapsed: boolean;
  mini?: boolean;
  animate?: boolean;
  badgeFor: (id: string) => number | undefined;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  registerRowRef: RegisterRef<HTMLElement>;
  openMenus: Record<string, boolean>;
  activeChild: string | null;
  onToggleMenu: (id: string) => void;
  onSelectChild?: (id: string) => void;
  onNewBoard: () => void;
  onNewCircle: () => void;
}

function NavSectionBlock({
  section,
  activeId,
  collapsed,
  mini,
  animate,
  badgeFor,
  onToggle,
  onSelect,
  registerRowRef,
  openMenus,
  activeChild,
  onToggleMenu,
  onSelectChild,
  onNewBoard,
  onNewCircle,
}: NavSectionBlockProps) {
  const { t } = useLanguage();
  // On the icon rail the section header becomes a hairline divider
  // and the rows are always shown (an accordion makes no sense at
  // 76px — there is nothing to read).
  const sectionCollapsed = mini ? false : collapsed;
  return (
    <div className="flex flex-col gap-3">
      <div
        className={
          "relative " +
          (animate
            ? "transition-[height] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none"
            : "")
        }
        style={{ height: mini ? 1 : 20 }}
      >
        <button
          type="button"
          onClick={() => onToggle(section.id)}
          aria-expanded={!collapsed}
          aria-hidden={mini || undefined}
          tabIndex={mini ? -1 : undefined}
          className={
            "absolute inset-x-0 top-0 flex w-full cursor-pointer items-center justify-between text-left " +
            (animate ? "transition-opacity duration-200 " : "") +
            (mini ? "pointer-events-none opacity-0" : "opacity-100")
          }
        >
          <span className="text-xs font-medium text-muted">
            {section.title}
          </span>
          {/* P1-E #28: chevron rotation is the CSS `.chevron-rot`
              transition (was a GSAP rotation tween). `rotate` is
              compositor-friendly. */}
          <span
            className={
              "chevron-rot inline-flex " +
              (collapsed ? "-rotate-90" : "rotate-0")
            }
          >
            <Icon name="chevron-down" size={20} className="leading-none text-muted" />
          </span>
        </button>
        <div
          aria-hidden="true"
          className={
            "absolute inset-x-2 top-0 h-px bg-line " +
            (animate ? "transition-opacity delay-100 duration-300 " : "") +
            (mini ? "opacity-100" : "opacity-0")
          }
        />
      </div>
      {/* P1-E #28: section open/close is the grid-template-rows
          0fr<->1fr trick (CSS `.acc-wrap`/`.acc-inner`) instead of a
          GSAP height:0<->auto tween. Rows stay mounted so refs and
          pill measurements survive. */}
      <div className={sectionCollapsed ? "acc-wrap [grid-template-rows:0fr]" : "acc-wrap [grid-template-rows:1fr]"}>
        <div className="acc-inner flex flex-col gap-1">
          {section.items.map((item) => (
            <div key={item.id} className="flex flex-col">
              <NavRow
                item={item}
                active={item.id === activeId}
                badge={badgeFor(item.id)}
                mini={mini}
                animate={animate}
                onSelect={onSelect}
                registerRef={registerRowRef}
                expandable={!!item.children?.length}
                expanded={!!openMenus[item.id]}
                onToggleExpand={() => onToggleMenu(item.id)}
              />
              {item.children && !mini && (
                <div
                  className={
                    openMenus[item.id]
                      ? "acc-wrap [grid-template-rows:1fr]"
                      : "acc-wrap [grid-template-rows:0fr]"
                  }
                >
                  <div className="acc-inner">
                    <SubmenuTree>
                      {item.children.map((child) => {
                        const childActive =
                          (activeChild ?? item.children?.[0]?.id) === child.id;
                        return (
                          <div key={child.id} className="relative">
                            <Link
                              href={child.href ?? item.href ?? "/tasks"}
                              onClick={() => onSelectChild?.(child.id)}
                              className={clsx(
                                "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs",
                                childActive
                                  ? "bg-active font-medium text-ink"
                                  : "nav-row-hoverable text-muted",
                              )}
                            >
                            {child.photoUrl !== undefined ? (
                              <span
                                className={clsx(
                                  "flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-lg text-[10px] font-semibold",
                                  childActive
                                    ? "bg-accent text-on-accent"
                                    : "border border-line bg-surface text-ink"
                                )}
                              >
                                {child.photoUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={child.photoUrl}
                                    alt=""
                                    className="size-6 object-cover"
                                  />
                                ) : (
                                  initialsOf(child.label)
                                )}
                              </span>
                            ) : (
                              <span className="flex w-[15px] shrink-0 items-center justify-center">
                                <span className="size-1.5 rounded-full bg-current" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate">
                              {child.label}
                            </span>
                            {child.count !== undefined && (
                              <span className="rounded-full bg-surface px-1.5 py-px text-[10px] font-semibold text-muted">
                                {child.count}
                              </span>
                            )}
                            </Link>
                          </div>
                        );
                      })}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={
                            item.id === "circle" ? onNewCircle : onNewBoard
                          }
                          className="nav-row-hoverable flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-muted"
                        >
                          <Icon
                            name="plus"
                            size={15}
                            className="shrink-0 leading-none"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {item.id === "circle"
                              ? t("nav.newCircle")
                              : t("nav.newBoard")}
                          </span>
                        </button>
                      </div>
                    </SubmenuTree>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Map a pathname to the nav item id that should be active. */
function routeToNavId(pathname: string): string {
  if (pathname.startsWith("/circle")) return "circle";
  if (pathname.startsWith("/my-collaborations")) return "my-collab";
  if (pathname.startsWith("/collaborations")) return "collaborations";
  if (pathname.startsWith("/search")) return "search";
  if (pathname.startsWith("/inbox")) return "inbox";
  if (pathname.startsWith("/tasks")) return "tasks";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname === "/" || pathname.startsWith("/dashboard")) return "feeds";
  return DEFAULT_ACTIVE_ID;
}

export function Sidebar() {
  const { t } = useLanguage();
  const sessionUser = useSessionUser();
  const isAdminTier =
    sessionUser?.role === "monitor" || sessionUser?.role === "super_admin";
  const pathname = usePathname();
  // Route-aware active state: init from URL, sync on navigation.
  const [activeId, setActiveId] = useState(() => routeToNavId(pathname));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  // The highlighted board in the Tasks submenu is whichever
  // board the URL names.
  const activeChild = pathname.startsWith("/tasks/")
    ? (pathname.split("/")[2] ?? null)
    : pathname.startsWith("/circle/")
      ? (pathname.split("/")[2] ?? null)
      : null;
  const [miniPref, setMiniPref] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023.5px)");
    const apply = () => setIsMobile(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  // Below lg the sidebar is a drawer and always shows the full nav:
  // the rail preference is a desktop-only treatment, labels must
  // stay visible while wayfinding on a phone.
  const mini = isMobile ? false : miniPref;
  const mobileOpen = useMobileNavOpen();
  const handleAsideClick = (event: { target: EventTarget | null }) => {
    if (isMobile && (event.target as HTMLElement | null)?.closest("a")) {
      setMobileNav(false);
    }
  };
  const [animateWidth, setAnimateWidth] = useState(false);
  const inboxUnread = useInboxUnreadCount();

  const areaRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const placedRef = useRef(false);
  const scrollSettleRef = useRef<number | undefined>(undefined);

  // Sync activeId with pathname on navigation.
  useEffect(() => {
    setActiveId(routeToNavId(pathname));
  }, [pathname]);

  // The Tasks submenu opens on its own page.
  useEffect(() => {
    if (pathname.startsWith("/tasks")) {
      setOpenMenus((prev) => (prev.tasks ? prev : { ...prev, tasks: true }));
    }
    if (pathname.startsWith("/circle")) {
      setOpenMenus((prev) =>
        prev.circle ? prev : { ...prev, circle: true }
      );
    }
  }, [pathname]);

  // Apply the stored rail preference BEFORE the browser paints
  // (see the header note — this is what stops the collapse
  // animation replaying on every page change).
  useLayoutEffect(() => {
    try {
      if (window.localStorage.getItem(RAIL_STORAGE_KEY) === "1") {
        setMiniPref(true);
      }
    } catch {
      // Storage unavailable (private mode) — the rail just won't persist.
    }
  }, []);

  // Arm the width transition a frame after mount: the stored
  // state above snaps in unanimated; every later toggle animates.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setAnimateWidth(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Rail-toggle tooltip, portaled to <body> like the NavRow
  // tooltips. The old in-flow span lived inside this button, whose
  // z-10 stacking context loses to the sticky TopBar (z-20): the
  // TopBar painted over the tooltip's right half (user report:
  // "hover text ketutup top bar"). The native title is gone too,
  // so the OS tooltip never stacks on top of this one.
  const [toggleTipPos, setToggleTipPos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [toggleTipOpen, setToggleTipOpen] = useState(false);
  const toggleTipTimer = useRef<number | undefined>(undefined);
  const toggleTipExitTimer = useRef<number | undefined>(undefined);
  const showToggleTip = (el: HTMLElement) => {
    window.clearTimeout(toggleTipTimer.current);
    window.clearTimeout(toggleTipExitTimer.current);
    toggleTipTimer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      setToggleTipPos({ x: r.right + 12, y: r.top + r.height / 2 });
    }, 300);
  };
  const hideToggleTip = () => {
    window.clearTimeout(toggleTipTimer.current);
    setToggleTipOpen(false);
    window.clearTimeout(toggleTipExitTimer.current);
    toggleTipExitTimer.current = window.setTimeout(
      () => setToggleTipPos(null),
      155,
    );
  };
  // Flip to the open style one frame after mount (see NavRow).
  useEffect(() => {
    if (!toggleTipPos) return;
    const raf = requestAnimationFrame(() => setToggleTipOpen(true));
    return () => cancelAnimationFrame(raf);
  }, [toggleTipPos]);
  useEffect(
    () => () => {
      window.clearTimeout(toggleTipTimer.current);
      window.clearTimeout(toggleTipExitTimer.current);
    },
    [],
  );

  const toggleMini = () => {
    setMiniPref((value) => {
      const next = !value;
      try {
        window.localStorage.setItem(RAIL_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Non-fatal: persistence is a nicety, not the feature.
      }
      return next;
    });
  };

  // Ctrl/Cmd+B toggles the rail (VS Code convention) — never while
  // the user is typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "b") {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      toggleMini();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const boards = useBoards();
  const serverBoards = useServerTeamBoards();
  const circles = useCircles();
  const { list: ownedCollabs } = useOwnedCollabs();
  // A team board whose collaboration is completed stays
  // hidden until the collab is reopened; its data is kept.
  // Server boards come first; a local team board whose collab
  // is already on the server is hidden (the shared board
  // replaces it).
  const boardChildren: NavChild[] = [
    ...serverBoards
      .filter((b) => !isCollabCompleted(ownedCollabs, b.collabId, b.name))
      .map((b) => ({
        id: teamBoardId(b.collabId),
        label: b.name,
        count: b.openCount > 0 ? b.openCount : undefined,
        href: `/tasks/${teamBoardId(b.collabId)}`,
      })),
    ...boards
      .filter(
        (b) =>
          (b.kind !== "team" ||
            !isCollabCompleted(ownedCollabs, b.collabId, b.collabName)) &&
          !(
            b.kind === "team" &&
            b.collabId &&
            serverBoards.some((s) => s.collabId === b.collabId)
          ),
      )
      .map((b) => ({
        id: b.id,
        label: b.name,
        count: openTaskCount(b),
        href: `/tasks/${b.id}`,
      })),
  ];

  // The Circle submenu mirrors the Tasks one: one row per circle
  // the user can open, with its unread count as the trailing chip.
  const circleChildren: NavChild[] = (circles ?? []).map((c) => ({
    id: c.id,
    label: c.title,
    count: c.unreadCount > 0 ? c.unreadCount : undefined,
    href: `/circle/${c.id}`,
    photoUrl: c.photoProfileUrl,
  }));

  // Total unread across every circle, for the Circle nav badge.
  const circleUnreadTotal = (circles ?? []).reduce(
    (n, c) => n + (c.unreadCount ?? 0),
    0,
  );

  const badgeFor = (id: string) =>
    id === "inbox" && inboxUnread > 0
      ? inboxUnread
      : id === "circle" && circleUnreadTotal > 0
        ? circleUnreadTotal
        : undefined;

  const activeVisible = useMemo(() => {
    for (const section of NAV_SECTIONS) {
      if (section.items.some((item) => item.id === activeId)) {
        return !collapsed[section.id];
      }
    }
    return true;
  }, [activeId, collapsed]);

  // P1-E #28: the pill is positioned with `transform: translateY()` and
  // faded with `opacity` — the ONLY animated props — both compositor-only.
  // The CSS `.active-pill` transition animates them (jump on first mount).
  // Its fixed height (h-9) matches a standard nav row, so no `height`/`top`
  // layout tweens are needed (the old GSAP implementation animated top,
  // height, and opacity — all off-GPU / layout-triggering).
  const positionPill = () => {
    const area = areaRef.current;
    const pill = pillRef.current;
    if (!area || !pill) return;
    const row = rowRefs.current.get(activeId);
    if (!row) {
      pill.style.opacity = "0";
      return;
    }
    const y = row.getBoundingClientRect().top - area.getBoundingClientRect().top;
    // While the nav is scrolled so the active row sits outside
    // its viewport, the pill hides instead of floating over
    // the brand or the profile footer.
    const stack = stackRef.current;
    if (stack) {
      const sr = stack.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      if (rr.bottom <= sr.top || rr.top >= sr.bottom) {
        pill.style.opacity = "0";
        return;
      }
    }
    // Snap only the very first placement: this instance is
    // persistent (RootShell, root layout), so after mount the
    // pill glides everywhere — in-page and across page changes
    // alike — and never has to be re-placed from scratch.
    if (!placedRef.current) {
      pill.style.transition = "none";
      pill.style.transform = `translateY(${y}px)`;
      pill.style.opacity = activeVisible ? "1" : "0";
      void pill.offsetWidth; // flush so the next change animates via CSS
      pill.style.transition = "";
      placedRef.current = true;
      return;
    }
    pill.style.transform = `translateY(${y}px)`;
    pill.style.opacity = activeVisible ? "1" : "0";
  };

  const positionPillRef = useRef(positionPill);
  positionPillRef.current = positionPill;

  // While the nav scrolls, the pill has to track its row
  // instantly. Its 220ms glide transition exists for page
  // changes; left on during a scroll, every re-measure starts
  // a fresh glide toward the latest position, so the pill
  // trails behind the row the whole way down. Suspend the
  // transition while scrolling, restore it once settled.
  const handleNavScroll = () => {
    const pill = pillRef.current;
    if (pill) pill.style.transition = "none";
    positionPillRef.current();
    window.clearTimeout(scrollSettleRef.current);
    scrollSettleRef.current = window.setTimeout(() => {
      if (pillRef.current) pillRef.current.style.transition = "";
    }, 120);
  };

  useEffect(
    () => () => window.clearTimeout(scrollSettleRef.current),
    [],
  );

  useLayoutEffect(() => {
    positionPillRef.current();
  }, [activeId, activeVisible, mini]);

  // Keep the pill glued to its row through ANY layout motion —
  // accordion open/close, rail collapse (section headers swap for
  // dividers, sections force-expand): a ResizeObserver on the nav
  // stack re-measures whenever the stack's height changes, instead
  // of guessing a settle timeout and letting the pill trail late.
  useEffect(() => {
    const stack = stackRef.current;
    if (!stack || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => positionPillRef.current());
    observer.observe(stack);
    return () => observer.disconnect();
  }, []);

  const toggleMenu = (id: string) => {
    setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }));
    window.setTimeout(() => positionPillRef.current(), 320);
  };

  const toggleSection = (id: string) => {
    const isCollapsed = !!collapsed[id];
    setCollapsed((prev) => ({ ...prev, [id]: !isCollapsed }));
    // Re-measure the pill once the CSS accordion transition (300ms) settles,
    // so it follows the row to its new position. (The chevron rotation and
    // the open/close both run as pure CSS now — no GSAP.)
    window.setTimeout(() => positionPillRef.current(), 320);
  };

  const registerRow: RegisterRef<HTMLElement> = (id, el) => {
    if (el) rowRefs.current.set(id, el);
    else rowRefs.current.delete(id);
  };

  return (
    <aside
      style={mini ? { width: RAIL_WIDTH } : undefined}
      onClick={handleAsideClick}
      className={clsx(
        "w-(--uf-sidebar-w) shrink-0 border-r-[0.5px] border-line bg-chrome",
        animateWidth &&
          "lg:transition-[width] lg:duration-[380ms] lg:ease-(--uf-ease-out) motion-reduce:transition-none",
        // Below lg the sidebar leaves the flow and becomes a drawer:
        // fixed above the backdrop, slid by the mobile-nav store.
        "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:transition-transform max-lg:duration-300 max-lg:ease-(--uf-ease-out)",
        mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"
      )}
    >
      <div
        ref={areaRef}
        className={clsx(
          "relative flex h-full flex-col py-6",
          mini ? "px-3" : "px-6",
          animateWidth &&
            "transition-[padding] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none",
          !animateWidth && "[&_.active-pill]:[transition:none]"
        )}
      >
        <div
          ref={pillRef}
          className={clsx(
            "active-pill absolute top-0 z-0 h-9 rounded-md bg-active",
            mini ? "right-3 left-3" : "right-6 left-6"
          )}
          style={{ opacity: 0 }}
        />


          {/* Brand + rail toggle: the panel-glyph button sits at
              the row's right edge, icon only (user placement). On
              the rail the brand cluster clips away and the button
              stays as the row's only element, centered. */}
          <div
            className={clsx(
              "flex items-center",
              mini ? "justify-center" : "gap-2"
            )}
          >
            <div
              className={clsx(
                "flex items-center gap-3 overflow-hidden",
                animateWidth &&
                  "transition-[max-width,opacity] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none",
                mini ? "max-w-0 opacity-0" : "max-w-[200px] opacity-100"
              )}
            >
              <LogoMark className="size-[31px] shrink-0 text-ink" />
              <span className="text-base font-medium whitespace-nowrap">
                Underflow
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                hideToggleTip();
                toggleMini();
              }}
              onMouseEnter={(e) => showToggleTip(e.currentTarget)}
              onMouseLeave={hideToggleTip}
              onFocus={(e) => showToggleTip(e.currentTarget)}
              onBlur={hideToggleTip}
              aria-expanded={!mini}
              aria-label={mini ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
              className={clsx(
                "nav-row-hoverable relative z-10 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:text-ink",
                !mini && "ml-auto"
              )}
            >
              <SidebarPanelIcon />
            </button>
            {toggleTipPos &&
              createPortal(
                <span
                  aria-hidden="true"
                  data-open={toggleTipOpen}
                  style={{ left: toggleTipPos.x, top: toggleTipPos.y }}
                  className="uf-tip pointer-events-none fixed z-[100] -translate-y-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface shadow-lg"
                >
                  {mini
                    ? t("nav.expandSidebar")
                    : t("nav.collapseSidebar")}
                </span>,
                document.body,
              )}
          </div>

          {/* Nav sections */}
          <nav
            ref={stackRef}
            onScroll={handleNavScroll}
            className="no-scrollbar mt-6 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto"
          >
            {NAV_SECTIONS.map((section) => (
              <NavSectionBlock
                key={section.id}
                section={{
                  ...section,
                  title: SECTION_TITLE_KEYS[section.id]
                    ? t(SECTION_TITLE_KEYS[section.id])
                    : section.title,
                  items: section.items
                    .map((item) =>
                      item.id === "tasks"
                        ? { ...item, children: boardChildren }
                        : item.id === "circle"
                          ? { ...item, children: circleChildren }
                          : item,
                    )
                    .concat(
                      section.id === "tools" && isAdminTier
                        ? [
                            {
                              id: "admin",
                              label: "Admin",
                              icon: "shield",
                              href: "/admin",
                              hard: true,
                            },
                          ]
                        : [],
                    ),
                }}
                activeId={activeId}
                collapsed={!!collapsed[section.id]}
                mini={mini}
                animate={animateWidth}
                badgeFor={badgeFor}
                onToggle={toggleSection}
                onSelect={setActiveId}
                registerRowRef={registerRow}
                openMenus={openMenus}
                activeChild={activeChild}
                onToggleMenu={toggleMenu}
                onNewBoard={() => setCreateBoardOpen(true)}
                onNewCircle={() => setCreateCircleOpen(true)}
              />
            ))}
          </nav>

        {/* Profile footer: pinned under the scrolling nav. */}
        <div className="mt-6 flex shrink-0 flex-col gap-3">
          <div className="h-px w-full bg-line" />

          {/* Profile card — links to the current user's own profile,
              with the icon-only Log out button beside it (below it on
              the collapsed rail). */}
          <div
            className={clsx(
              "flex",
              mini ? "flex-col items-center gap-2" : "items-center gap-2",
            )}
          >
            {/* prefetch={false}: the server render of /profile/me has
                no token, so prefetching it 401s on every login — the
                profile loads on click instead. */}
            <Link
              href="/profile/me"
              prefetch={false}
              aria-label={t("nav.viewYourProfile")}
              className={clsx(
                "group relative z-10 flex cursor-pointer items-center rounded-sm bg-surface p-1",
                mini ? "justify-center" : "min-w-0 flex-1 justify-between",
              )}
            >
            <div className="flex items-center gap-1">
              <Avatar size={28} rounded="sm" src={CURRENT_USER.photo} alt={CURRENT_USER.name} />
              <div
                className={clsx(
                  "flex flex-col gap-0.5 overflow-hidden",
                  animateWidth &&
                    "transition-[max-width,opacity] duration-[380ms] ease-(--uf-ease-out) motion-reduce:transition-none",
                  mini ? "w-0 max-w-0 opacity-0" : "w-[97px] max-w-[97px] opacity-100"
                )}
              >
                <span className="text-2xs font-medium whitespace-nowrap">
                  {CURRENT_USER.name}
                </span>
                <span className="truncate text-2xs whitespace-nowrap text-muted">
                  {CURRENT_USER.email}
                </span>
              </div>
            </div>
            {!mini && (
              <Icon name="chevrons-up-down" size={20} className="text-muted" />
            )}
            {mini && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 translate-x-[-4px] rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-hover:delay-300"
              >
                {CURRENT_USER.name}
              </span>
            )}
            </Link>
            <div className="group relative shrink-0">
              <LogoutButton variant="icon" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 translate-x-[-4px] rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-hover:delay-300 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
              >
                {t("nav.logOut")}
              </span>
            </div>
          </div>
        </div>
      </div>
      <CreateBoardDialog />
    </aside>
  );
}
