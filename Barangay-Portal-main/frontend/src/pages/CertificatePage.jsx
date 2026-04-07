import { useParams, useNavigate } from "react-router-dom";
import { useEffect } from "react";

function CertificatePage() {
  const { referenceNo } = useParams();
  const navigate = useNavigate();


  // Fetch the certificate PDF when the component mounts
  useEffect(() => {
    const token = localStorage.getItem("token");
if (!token) {
  navigate("/login");
  return;
}

    fetch(`http://localhost:5000/api/certificates/${referenceNo}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    })
      .then(res => {
        if (!res.ok) throw new Error("Failed to fetch certificate");
        return res.blob();
      })

      .then(blob => {
  const url = window.URL.createObjectURL(blob);
  window.open(url);

  setTimeout(() => {
    window.URL.revokeObjectURL(url);
    navigate("/staff/dashboard");
  }, 1000);
})
.catch(err => {
  alert(err.message);
  navigate("/staff/dashboard");
});
  }, [referenceNo, navigate]);

  return <h2>Opening certificate...</h2>;
}

export default CertificatePage;