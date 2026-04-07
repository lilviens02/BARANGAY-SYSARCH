import React, { useEffect, useState } from "react";
import RequestModal from "./RequestModal";
import "./MyRequests.css";

function MyRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user"));
    } catch {
      return null;
    }
  })();

  const loadRequests = async () => {
    const token = localStorage.getItem("token");

    if (!token || !user?.id) {
      setRequests([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const res = await fetch(
        `http://localhost:5000/api/resident-requests/${user.id}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Failed to load requests");
      }

      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Failed to load requests");
      setRequests([]);
    } finally {
      setLoading(false);
    }
  };

 useEffect(() => {
  loadRequests();
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [reloadKey]);

  const handleSubmitted = () => {
    setShowModal(false);
    setReloadKey(prev => prev + 1);
  };

  return (
    <div className="dashboard-page">
      <div className="page-header">
        <div>
          <h1>My Requests</h1>
          <p>Submit and track your certificate requests</p>
        </div>

        <button className="primary-btn" onClick={() => setShowModal(true)}>
          New Request
        </button>
      </div>

     {error && <p style={{ color: "red", marginBottom: 16 }}>{error}</p>}

      <div className="table-card">
        <div className="table-title">Request History</div>

        <table className="requests-table">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Document</th>
              <th>Purpose</th>
              <th>Date</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
            <td colSpan="5" className="empty">Loading...</td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
              <td colSpan="5" className="empty">No requests yet</td>
              </tr>
            ) : (
              requests.map(req => (
               <tr key={req.RequestID || req.ReferenceNo}>
                  <td>{req.ReferenceNo}</td>
                  <td>{req.DocumentType}</td>
                  <td>{req.Purpose}</td>
                  <td>{new Date(req.DateSubmitted).toLocaleDateString()}</td>
                 <td>
  <span className={`status ${String(req.Status).toLowerCase()}`}>
    {req.Status}
  </span>
</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <RequestModal
          close={() => setShowModal(false)}
          onSubmitted={handleSubmitted}
        />
      )}
    </div>
  );
}

export default MyRequests;