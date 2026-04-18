import { useState } from 'react';
import './Page.css';

export default function BusinessSettings() {
  const [bizName, setBizName] = useState('Global Trade Solutions');
  const [gst, setGst] = useState('22AAAAA0000A1Z5');
  const [contact, setContact] = useState('Alex Rivera');
  const [address, setAddress] = useState('42nd Commercial Avenue, Industrial Hub, Phase II, Sector 12');

  return (
    <div className="pageContainer">
      <div className="pageHeader">
        <div>
          <h1>Business Settings</h1>
          <p>Update your organization's core information for invoices, taxes, and reports.</p>
        </div>
      </div>

      <div className="businessGrid">
        <section className="card settingsForm">
          <label>Business Name<input value={bizName} onChange={(e) => setBizName(e.target.value)} /></label>
          <label>GST/Tax Number<input value={gst} onChange={(e) => setGst(e.target.value)} /></label>
          <label>Contact Person<input value={contact} onChange={(e) => setContact(e.target.value)} /></label>
          <label>Address<textarea value={address} onChange={(e) => setAddress(e.target.value)} /></label>
          <button className="saveBtn">Save Changes</button>
        </section>

        <div className="settingsPanes">
          <section className="card infoCard">
            <h3>Legal Compliance</h3>
            <p>Ensure your GST/Tax number is verified. Incorrect info may lead to reconciliation errors.</p>
          </section>
          <section className="card successCard">
            <h3>Data Privacy</h3>
            <p>Your business info is encrypted and used only for document generation and compliance.</p>
          </section>
          <section className="card locationCard">
            <h3>Connected Storefront</h3>
            <p>Terminal #804 - Active</p>
          </section>
        </div>
      </div>
    </div>
  );
}
