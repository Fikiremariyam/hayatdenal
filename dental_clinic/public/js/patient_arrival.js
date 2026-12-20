$(document).on("app_ready", () => {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }

  frappe.realtime.on("patient_arrived", (data) => {
    const name = frappe.utils.escape_html(data.patient || "");

    // 1. Sound
    frappe.utils.play_sound("alert");

    // 2. Popup that stays until the doctor clicks it
    frappe.msgprint({
      title: __("Patient Arrived"),
      indicator: "green",
      message: `<div style="font-size:18px"><b>${name}</b> has arrived
                ${data.time ? `for the ${data.time} appointment` : ""}.</div>`,
      primary_action: {
        label: __("Open Appointment"),
        action: () => frappe.set_route("Form", "Patient Appointment", data.appointment),
      },
    });

    // 3. Browser notification (shows even if the tab is in the background)
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Patient arrived", { body: `${data.patient} is waiting` });
    }

    // 4. Flash the tab title
    const original = document.title;
    let on = false;
    const flash = setInterval(() => {
      document.title = (on = !on) ? "🔔 Patient arrived" : original;
    }, 1000);
    setTimeout(() => { clearInterval(flash); document.title = original; }, 15000);
  });
});