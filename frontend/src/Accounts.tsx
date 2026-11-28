import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Download, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type { Role, Session } from "./types";
import { ErrorBox, Loading, PageHead } from "./ui";

type Account = { username: string; role: Role };
const roles: Role[] = ["admin", "cashier", "kitchen", "bar"];
const roleLabel = (role: Role) =>
  role === "kitchen" ? "roleKitchen" : role === "bar" ? "roleBar" : role;

function ChangePassword({ logout }: { logout: () => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [invalid, setInvalid] = useState(false);
  const change = useMutation({
    mutationFn: () =>
      api.post("/auth/password", {
        current_password: current,
        new_password: password,
      }),
    onSuccess: () => {
      setCurrent("");
      setPassword("");
      setConfirm("");
      toast.success(t("passwordChanged"));
      logout();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    change.mutate();
  }
  return (
    <section className="panel v2-panel">
      <div className="v2-section-head">
        <h2>{t("changePassword")}</h2>
        <p>{t("passwordLogout")}</p>
      </div>
      <form className="v2-form" onSubmit={submit}>
        <fieldset disabled={change.isPending} className="v2-fields">
          <label>
            {t("currentPassword")}
            <input
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label>
            {t("newPassword")}
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={200}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            {t("confirmPassword")}
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={200}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          <button className="btn btn-primary">
            {t(change.isPending ? "saving" : "changePassword")}
          </button>
        </fieldset>
        {invalid && (
          <p role="alert" className="inline-error">
            {t("passwordMismatch")}
          </p>
        )}
        {change.isError && (
          <p role="alert" className="inline-error">
            {errorMessage(change.error)}
          </p>
        )}
      </form>
    </section>
  );
}

function Administration({
  session,
  logout,
}: {
  session: Session;
  logout: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("cashier");
  const [resetUser, setResetUser] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConsent, setResetConsent] = useState(false);
  const [backupConsent, setBackupConsent] = useState(false);
  const users = useQuery({
    queryKey: ["users"],
    queryFn: async () => (await api.get<Account[]>("/users")).data,
  });
  const create = useMutation({
    mutationFn: () =>
      api.post("/users", { username: username.trim(), password, role }),
    onSuccess: () => {
      setUsername("");
      setPassword("");
      toast.success(t("accountCreated"));
      client.invalidateQueries({ queryKey: ["users"] });
    },
  });
  const reset = useMutation({
    mutationFn: () =>
      api.post(`/users/${encodeURIComponent(resetUser)}/password`, {
        password: resetPassword,
      }),
    onSuccess: () => {
      setResetPassword("");
      setResetConsent(false);
      toast.success(t("passwordReset"));
      if (resetUser === session.user.username) logout();
    },
  });
  const backup = useMutation({
    mutationFn: async () => {
      const response = await api.get<Blob>("/backup", {
        responseType: "blob",
        timeout: 60000,
      });
      const disposition = String(response.headers["content-disposition"] ?? "");
      const name =
        /filename="?([A-Za-z0-9._-]+)"?/.exec(disposition)?.[1] ??
        "el-valle-backup.sqlite3";
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onSuccess: () => {
      setBackupConsent(false);
      toast.success(t("backupSaved"));
    },
  });
  function createUser(event: FormEvent) {
    event.preventDefault();
    if (username.trim() && password.length >= 12) create.mutate();
  }
  function resetUserPassword(event: FormEvent) {
    event.preventDefault();
    if (resetUser && resetConsent && resetPassword.length >= 12) reset.mutate();
  }
  return (
    <>
      <section className="panel v2-panel">
        <div className="v2-section-head">
          <h2>{t("createAccount")}</h2>
          <p>{t("passwordRule")}</p>
        </div>
        <form onSubmit={createUser} className="v2-form">
          <fieldset disabled={create.isPending} className="v2-fields">
            <label>
              {t("username")}
              <input
                required
                autoComplete="off"
                minLength={1}
                maxLength={40}
                pattern="[A-Za-z0-9][A-Za-z0-9_.-]{0,39}"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label>
              {t("password")}
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={12}
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label>
              {t("role")}
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {roles.map((item) => (
                  <option key={item} value={item}>
                    {t(roleLabel(item))}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-primary">
              {t(create.isPending ? "saving" : "createAccount")}
            </button>
          </fieldset>
          {create.isError && (
            <p role="alert" className="inline-error">
              {errorMessage(create.error)}
            </p>
          )}
        </form>
        {users.isPending ? (
          <Loading />
        ) : users.isError ? (
          <ErrorBox error={users.error} retry={() => users.refetch()} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("username")}</th>
                  <th>{t("role")}</th>
                </tr>
              </thead>
              <tbody>
                {users.data.map((user) => (
                  <tr key={user.username}>
                    <td>{user.username}</td>
                    <td>{t(roleLabel(user.role))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel v2-panel">
        <div className="v2-section-head">
          <h2>{t("resetPassword")}</h2>
          <p>{t("passwordLogout")}</p>
        </div>
        <form className="v2-form" onSubmit={resetUserPassword}>
          <fieldset disabled={reset.isPending} className="v2-fields">
            <label>
              {t("username")}
              <select
                required
                value={resetUser}
                onChange={(e) => {
                  setResetUser(e.target.value);
                  setResetConsent(false);
                }}
              >
                <option value="">—</option>
                {users.data?.map((user) => (
                  <option key={user.username} value={user.username}>
                    {user.username}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("newPassword")}
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={200}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
              />
            </label>
            <label className="v2-check v2-wide">
              <input
                required
                type="checkbox"
                checked={resetConsent}
                onChange={(e) => setResetConsent(e.target.checked)}
              />
              <span>{t("resetConfirm")}</span>
            </label>
            <button
              className="btn btn-primary"
              disabled={!resetUser || !resetConsent}
            >
              {t(reset.isPending ? "saving" : "resetPassword")}
            </button>
          </fieldset>
          {reset.isError && (
            <p role="alert" className="inline-error">
              {errorMessage(reset.error)}
            </p>
          )}
        </form>
      </section>
      <section className="panel v2-panel backup-panel">
        <div className="v2-section-head">
          <h2>
            <ShieldCheck size={20} /> {t("backup")}
          </h2>
          <p>{t("backupWarning")}</p>
        </div>
        <label className="v2-check">
          <input
            type="checkbox"
            checked={backupConsent}
            disabled={backup.isPending}
            onChange={(e) => setBackupConsent(e.target.checked)}
          />
          <span>{t("backupConsent")}</span>
        </label>
        <button
          className="btn btn-primary"
          disabled={!backupConsent || backup.isPending}
          onClick={() => backup.mutate()}
        >
          <Download size={17} />
          {t(backup.isPending ? "loading" : "downloadBackup")}
        </button>
        {backup.isError && (
          <p role="alert" className="inline-error">
            {errorMessage(backup.error)}
          </p>
        )}
      </section>
    </>
  );
}

export default function AccountsPage({
  session,
  logout,
}: {
  session: Session;
  logout: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <PageHead
        eyebrow={t("administration")}
        title={t("accounts")}
        description={t("accountIntro")}
      />
      <ChangePassword logout={logout} />
      {session.user.role === "admin" && (
        <Administration session={session} logout={logout} />
      )}
    </>
  );
}
