import React, { useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { jwtDecode } from "jwt-decode"; // 
import "./StaffDashboard.css";

function StaffLayout() {
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem("token");

    //  No token → redirect
    if (!token) {
      navigate("/login");
      return;
    }

    try {
      const decoded = jwtDecode(token);
      const now = Date.now() / 1000;

      //  Expired token → remove + redirect
      if (decoded.exp < now) {
        localStorage.removeItem("token");
        navigate("/login");
      }
    } catch (_) {
      //  Invalid token → remove + redirect
      localStorage.removeItem("token");
      navigate("/login");
    }
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem("token");
    navigate("/login");
  };

  return (
    <div className="admin-layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>Barangay Staff</h2>
          <span>Official Portal</span>
        </div>

        <nav className="sidebar-menu">
          <NavLink
            to="/staff/dashboard"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Document Requests
          </NavLink>

          <NavLink
            to="/staff/approvals"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Resident Approvals
          </NavLink>

          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
          >
            Logout
          </button>
        </nav>
      </aside>

      <main className="admin-content">
        <Outlet />
      </main>
    </div>
  );
}

export default StaffLayout;