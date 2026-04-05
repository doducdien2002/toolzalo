import React, { useState } from "react";
import { useAuth } from '../AuthContext'
import styles from "./LoginPage.module.css";

export function LoginPage() {
  const { login } = useAuth();
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [error,    setError]    = useState("");
  const [loading,  setLoading]  = useState(false);
  const [showPass, setShowPass] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      switch (err.code) {
        case "auth/user-not-found":
        case "auth/wrong-password":
        case "auth/invalid-credential":
          setError("Email hoặc mật khẩu không đúng"); break;
        case "auth/too-many-requests":
          setError("Đăng nhập quá nhiều lần, thử lại sau"); break;
        case "auth/user-disabled":
          setError("Tài khoản đã bị vô hiệu hoá"); break;
        default:
          setError("Đã có lỗi xảy ra, thử lại sau");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.root}>
      {/* Background grid */}
      <div className={styles.grid} />

      <div className={styles.card}>
        {/* Logo */}
        <div className={styles.logo}>
          <div className={styles.logoIcon}>Z</div>
          <div className={styles.logoText}>
            <span className={styles.logoMain}>ZaloTool</span>
            <span className={styles.logoSub}>Management System</span>
          </div>
        </div>

        <h2 className={styles.title}>Đăng nhập</h2>
        <p className={styles.desc}>Tài khoản do quản trị viên cấp</p>

        <form className={styles.form} onSubmit={handleSubmit}>
          {/* Email */}
          <div className={styles.field}>
            <label className={styles.label}>Email</label>
            <div className={styles.inputWrap}>
              <span className={styles.inputIcon}>✉</span>
              <input
                className={styles.input}
                type="email"
                placeholder="email@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>
          </div>

          {/* Password */}
          <div className={styles.field}>
            <label className={styles.label}>Mật khẩu</label>
            <div className={styles.inputWrap}>
              <span className={styles.inputIcon}>🔒</span>
              <input
                className={styles.input}
                type={showPass ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPass(v => !v)}
                tabIndex={-1}
              >
                {showPass ? "🙈" : "👁"}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className={styles.error}>
              <span>⚠️</span> {error}
            </div>
          )}

          {/* Submit */}
          <button
            className={styles.submitBtn}
            type="submit"
            disabled={loading || !email || !password}
          >
            {loading
              ? <span className={styles.spinner} />
              : "Đăng nhập →"
            }
          </button>
        </form>

        <div className={styles.footer}>
          Liên hệ quản trị viên nếu quên mật khẩu
        </div>
      </div>
    </div>
  );
}
