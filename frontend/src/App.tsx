import { useEffect, useState, type FormEvent } from "react";
import {
  Navigate,
  NavLink,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  BookOpen,
  ChefHat,
  ChevronRight,
  LayoutDashboard,
  Leaf,
  LogOut,
  Package,
  ShoppingBag,
  Sparkles,
  Wine,
  Wallet,
  ClipboardList,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, readSession, SESSION_KEY } from "./api";
import { HERO_IMAGE } from "./media";
import type { Role, Session } from "./types";
import { Brand, LanguageSwitch } from "./ui";
import DashboardPage from "./Dashboard";
import OrdersPage from "./Orders";
import StationsPage from "./Stations";
import InventoryPage from "./Inventory";
import InsightsPage from "./Insights";
import HelpPage from "./Help";
import AccountsPage from "./Accounts";
import CashPage from "./Cash";
import ReplenishmentPage from "./Replenishment";
import OperationsPage from "./Operations";
import AssetsPage from "./Assets";
import IncidentsPage from "./Incidents";

const home: Record<Role, string> = {
  admin: "/",
  cashier: "/orders",
  kitchen: "/kitchen",
  bar: "/bar",
};

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      onLogin(
        (
          await api.post<Session>("/auth/login", {
            username: username.trim(),
            password,
          })
        ).data,
      );
    } catch (err) {
      setError(errorMessage(err, "login"));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="login">
      <section className="login-story">
        <Brand />
        <div className="story-copy">
          <span className="eyebrow">
            <Leaf size={15} />
            {t("menuSubtitle")}
          </span>
          <h1>{t("loginTitle")}</h1>
          <p>{t("loginCopy")}</p>
          <div className="login-showcase" aria-hidden="true">
            <div className="showcase-frame">
              <img src={HERO_IMAGE} alt="" className="showcase-img" />
              <div className="showcase-scrim" />
              <div className="plate-note">
                <strong>{t("madeWithCare")}</strong>
                <span>COCHABAMBA · BOLIVIA</span>
              </div>
            </div>
          </div>
        </div>
        <small>{t("localFirst")}</small>
      </section>
      <section className="login-form-side">
        <LanguageSwitch />
        <form className="login-form" onSubmit={submit}>
          <span className="login-icon">
            <UtensilsLogo />
          </span>
          <p className="eyebrow">SILPANCHERÍA EL VALLE</p>
          <h2>{t("welcome")}</h2>
          <p>{t("loginIntro")}</p>
          <label htmlFor="username">{t("username")}</label>
          <input
            id="username"
            autoComplete="username"
            placeholder={t("usernamePlaceholder")}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            disabled={pending}
          />
          <label htmlFor="password">{t("password")}</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder={t("passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={pending}
          />
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary login-submit" disabled={pending}>
            {t(pending ? "signingIn" : "signIn")}
            <ArrowRight size={18} />
          </button>
          <p className="credential-hint">{t("credentialsHint")}</p>
        </form>
        <div className="login-footer">
          EL VALLE <span>·</span> {t("operations")}
        </div>
      </section>
    </div>
  );
}
function UtensilsLogo() {
  return <ChefHat size={28} strokeWidth={1.5} />;
}

export default function App() {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session | null>(readSession);
  const client = useQueryClient();
  const navigate = useNavigate();
  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
    client.clear();
    setSession(null);
    navigate("/", { replace: true });
  }
  useEffect(() => {
    const expired = () => {
      client.clear();
      setSession(null);
      toast.error(t("expired"));
    };
    window.addEventListener("el-valle-session-expired", expired);
    return () =>
      window.removeEventListener("el-valle-session-expired", expired);
  }, [client, t]);
  if (!session)
    return (
      <Login
        onLogin={(value) => {
          client.clear();
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
          setSession(value);
          navigate(home[value.user.role], { replace: true });
        }}
      />
    );
  const role = session.user.role;
  const links = [
    {
      path: "/operations",
      key: "operationsPage",
      icon: LayoutDashboard,
      roles: ["admin", "cashier"],
    },
    { path: "/assets", key: "assets", icon: Package, roles: ["admin"] },
    {
      path: "/incidents",
      key: "incidents",
      icon: ClipboardList,
      roles: ["admin"],
    },
    {
      path: "/cash",
      key: "cashPage",
      icon: Wallet,
      roles: ["admin", "cashier"],
    },
    {
      path: "/replenishment",
      key: "replenishment",
      icon: ClipboardList,
      roles: ["admin"],
    },
    { path: "/", key: "dashboard", icon: LayoutDashboard, roles: ["admin"] },
    {
      path: "/orders",
      key: "orders",
      icon: ShoppingBag,
      roles: ["admin", "cashier"],
    },
    {
      path: "/kitchen",
      key: "kitchen",
      icon: ChefHat,
      roles: ["admin", "kitchen"],
    },
    { path: "/bar", key: "bar", icon: Wine, roles: ["admin", "bar"] },
    { path: "/inventory", key: "inventory", icon: Package, roles: ["admin"] },
    { path: "/insights", key: "insights", icon: Sparkles, roles: ["admin"] },
    {
      path: "/accounts",
      key: "accounts",
      icon: BookOpen,
      roles: ["admin", "cashier", "kitchen", "bar"],
    },
  ];
  const roleName =
    role === "kitchen" ? "roleKitchen" : role === "bar" ? "roleBar" : role;
  const guard = (roles: Role[], page: React.ReactNode) =>
    roles.includes(role) ? page : <Navigate to={home[role]} replace />;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <p className="nav-label">{t("workspace")}</p>
        <nav aria-label={t("navigation")}>
          {links
            .filter((link) => link.roles.includes(role))
            .map(({ path, key, icon: Icon }) => (
              <NavLink
                end={path === "/"}
                key={path}
                to={path}
                aria-label={t(key)}
                title={t(key)}
                className={({ isActive }) =>
                  `nav-link ${isActive ? "selected" : ""}`
                }
              >
                <Icon size={19} strokeWidth={1.7} />
                <span>{t(key)}</span>
                {key === "insights" ? (
                  <span className="ai-pill">{t("ai")}</span>
                ) : (
                  <ChevronRight size={14} className="nav-chevron" />
                )}
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="valley-card">
            <div className="valley-card-head">
              <Leaf size={19} />
              <img
                src={HERO_IMAGE}
                alt=""
                aria-hidden="true"
                className="valley-thumb"
              />
            </div>
            <strong>{t("earthToTable")}</strong>
            <span>COCHABAMBA, BOLIVIA</span>
          </div>
          <NavLink
            to="/help"
            aria-label={t("help")}
            title={t("help")}
            className="nav-link help-link"
          >
            <BookOpen size={18} />
            <span>{t("help")}</span>
          </NavLink>
          <div className="user-card">
            <span className="avatar">
              {session.user.username.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <strong>{session.user.username}</strong>
              <small>{t(roleName)}</small>
            </div>
            <button
              title={t("logout")}
              aria-label={t("logout")}
              onClick={logout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span className="topbar-title">{t("operations")}</span>
          <div className="topbar-actions">
            <span className="live-dot">
              <i />
              {t("live")}
            </span>
            <LanguageSwitch />
            <span className="top-avatar">
              {session.user.username[0].toUpperCase()}
            </span>
          </div>
        </header>
        <main className="main-content">
          {(role === "kitchen" || role === "bar") && (
            <nav
              className="workspace-tabs station-route-tabs"
              aria-label={t("workspace")}
            >
              <NavLink to={role === "kitchen" ? "/kitchen" : "/bar"}>
                {t("ticketsTab")}
              </NavLink>
              <NavLink to="/replenishment">{t("replenishment")}</NavLink>
              <NavLink to="/incidents">{t("incidents")}</NavLink>
            </nav>
          )}
          <Routes>
            <Route
              path="/operations"
              element={guard(
                ["admin", "cashier"],
                <OperationsPage role={role} />,
              )}
            />
            <Route path="/assets" element={guard(["admin"], <AssetsPage />)} />
            <Route
              path="/incidents"
              element={guard(
                ["admin", "kitchen", "bar"],
                <IncidentsPage role={role} />,
              )}
            />
            <Route
              path="/cash"
              element={guard(["admin", "cashier"], <CashPage />)}
            />
            <Route
              path="/replenishment"
              element={guard(
                ["admin", "kitchen", "bar"],
                <ReplenishmentPage role={role} />,
              )}
            />
            <Route path="/" element={guard(["admin"], <DashboardPage />)} />
            <Route
              path="/orders"
              element={guard(["admin", "cashier"], <OrdersPage />)}
            />
            <Route
              path="/kitchen"
              element={guard(
                ["admin", "kitchen"],
                <StationsPage area="Cocina" />,
              )}
            />
            <Route
              path="/bar"
              element={guard(["admin", "bar"], <StationsPage area="Barra" />)}
            />
            <Route
              path="/inventory"
              element={guard(["admin"], <InventoryPage />)}
            />
            <Route
              path="/insights"
              element={guard(["admin"], <InsightsPage />)}
            />
            <Route path="/help" element={<HelpPage />} />
            <Route
              path="/accounts"
              element={<AccountsPage session={session} logout={logout} />}
            />
            <Route path="*" element={<Navigate to={home[role]} replace />} />
          </Routes>
        </main>
        <footer className="app-footer">
          <span>Silpanchería El Valle</span>
          <span>{t("brand")} · V2</span>
        </footer>
      </div>
    </div>
  );
}
