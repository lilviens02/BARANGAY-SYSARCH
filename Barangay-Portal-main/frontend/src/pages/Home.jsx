import React from "react";
import Navbar from "../components/Navbar";
import Hero from "../components/Hero";
import "./Home.css";

function Home() {
  return (
    <>
      <Navbar />

      <div className="page-with-navbar">
        <Hero />

        {/*  ADDED: matching section for About */}
        <section className="section" id="about">
          <div className="container">
            <h2>About the Barangay Portal</h2>
            <p className="section-sub">
              This portal helps residents access barangay services faster and more conveniently online.
            </p>

            <div className="card-grid-3">
              <div className="card">
                <h3>Fast Service</h3>
                <p>Submit requests and follow updates without needing to visit the office repeatedly.</p>
              </div>
              <div className="card">
                <h3>Secure Access</h3>
                <p>Role-based login keeps resident, staff, and admin features properly separated.</p>
              </div>
              <div className="card">
                <h3>Digital Records</h3>
                <p>Requests, certificates, and messages are organized in a central system.</p>
              </div>
            </div>
          </div>
        </section>

        {/* ADDED: matching section for Services */}
        <section className="section" id="services">
          <div className="container">
            <h2>Services</h2>
            <p className="section-sub">
              Explore the main services available through the barangay information system.
            </p>

            <div className="card-grid-4">
              <div className="card">
                <h3>Document Requests</h3>
                <p>Request barangay certificates and other official documents online.</p>
              </div>
              <div className="card">
                <h3>Account Management</h3>
                <p>Register, log in, and keep your resident profile updated.</p>
              </div>
              <div className="card">
                <h3>Announcements</h3>
                <p>Stay informed with barangay news, updates, and important notices.</p>
              </div>
              <div className="card">
                <h3>Messages</h3>
                <p>Communicate with the barangay office through the portal system.</p>
              </div>
            </div>
          </div>
        </section>

        {/*  ADDED: matching section for Announcements */}
        <section className="section" id="announcements">
          <div className="container">
            <h2>Announcements</h2>
            <p className="section-sub">
              Sample public announcements section for barangay updates and reminders.
            </p>

            <div className="card-grid-3">
              <div className="card">
                <h3>Office Schedule</h3>
                <p>Barangay office is open Monday to Friday, 8:00 AM to 5:00 PM.</p>
              </div>
              <div className="card">
                <h3>Community Notice</h3>
                <p>Please keep your contact details updated for faster response and notifications.</p>
              </div>
              <div className="card">
                <h3>Service Advisory</h3>
                <p>Some services may be temporarily delayed during system maintenance.</p>
              </div>
            </div>
          </div>
        </section>

        {/* CONTACT */}
        <section className="contact" id="contact">
          <div className="container contact-grid">
            <div className="contact-left">
              <h2>Need Assistance?</h2>
              <p>Our barangay staff is ready to help you with any questions or concerns.</p>

              <div className="contact-item">
                <strong>Visit Us</strong>
                <div>📍 Barangay Hall, [Street], Maynila</div>
              </div>

              <div className="contact-item">
                <strong>Call Us</strong>
                <div>📞 (02) 1234-5678 / 0912-345-6789</div>
              </div>

              <div className="contact-item">
                <strong>Email Us</strong>
                <div>✉ brgy.portal@example.ph</div>
              </div>
            </div>

            <div className="form-card contact-right">
              <h3>Send Us a Message</h3>
              <input placeholder="Your Name" />
              <input placeholder="Email Address" />
              <input placeholder="Subject" />
              <textarea placeholder="Your Message"></textarea>
              <button>Send Message</button>
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="footer">
          <div className="container">
            <div className="footer-grid">
              <div>
                <h4>Barangay Portal</h4>
                <p>The official digital services platform of Barangay 424 Zone 43, Maynila.</p>
              </div>

              <div>
                <h4>Services</h4>
                <p>Document Requests</p>
                <p>File Complaints</p>
                <p>Public Events</p>
                <p>Announcements</p>
              </div>

              <div>
                <h4>Information</h4>
                <p>Barangay Hall, [Street], Maynila</p>
                <p>(02) 1234-5678</p>
                <p>brgy.portal@example.ph</p>
                <p>Mon-Fri: 8:00 AM - 5:00 PM</p>
              </div>

              <div>
                <h4>Stay Updated</h4>
                <p>Subscribe to our newsletter for the latest announcements and updates.</p>
              </div>
            </div>

            <div className="footer-bottom">
              <div>© 2025 Barangay 424 Zone 43. All rights reserved.</div>
              <div>Privacy Policy | Terms of Service | Sitemap</div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}

export default Home;