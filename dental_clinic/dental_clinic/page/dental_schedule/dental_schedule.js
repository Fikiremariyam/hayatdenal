/* ---------------------------
   CONFIG — fieldnames on "Duty Assignment"
----------------------------*/
const DA_PRACTITIONER_FIELD = "healthcare_practitioner";  // Link → Healthcare Practitioner
const DA_NAME_FIELD = "full_name";                        // Data


frappe.pages['dental-schedule'].on_page_load = function (wrapper) {

    let page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'Dental Schedule',
        single_column: true
    });

    $(wrapper).html(`
       <!-- FIXED TOP WRAPPER -->
        <div id="top_bar" style="
            position: sticky;
            top: 0;
            z-index: 2000;
            background: #969090ff;
            padding: 10px 0;
        ">

            <!-- HEADER (CENTERED) -->
            <div id="dental_header" style="
                font-size:22px;
                font-weight:800;
                text-align:center;
                padding:10px 14px;
                background:#9ea1a8ff;
                border-radius:10px;
                margin: 0 12px 10px 12px;
            ">
                Dental Schedule
            </div>

            <!-- FILTER BAR -->
            <div id="filter_bar" style="
                display:flex;
                justify-content:center;
                gap:12px;
                padding:10px;
                background:#fff;
                border-radius:10px;
                margin: 0 12px;
                box-shadow: 0 2px 10px rgba(0,0,0,0.08);
            ">

                <select id="service_unit_filter" style="padding:6px; border:1px solid #ddd; border-radius:6px;">
                    <option value="">All Service Units</option>
                </select>

                <select id="employee_filter" style="padding:6px; border:1px solid #ddd; border-radius:6px;">
                    <option value="">All Employees</option>
                </select>

            </div>
        </div>

        <!-- CALENDAR -->
        <div id="calendar"></div>
    `);

    load_dependencies().then(() => {
        init_calendar();
    });
};


/* ---------------------------
   LOAD FULLCALENDAR
----------------------------*/
function load_dependencies() {
    return new Promise((resolve) => {
        if (window.FullCalendar) return resolve();

        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'https://cdn.jsdelivr.net/npm/fullcalendar@6.1.11/index.global.min.css';
        document.head.appendChild(css);

        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/fullcalendar@6.1.11/index.global.min.js';
        script.onload = resolve;
        document.head.appendChild(script);
    });
}


/* ---------------------------
   INIT
   Only "name" is requested here — it is always permitted.
   All other fields are read from the full doc in load_events().
----------------------------*/
function init_calendar() {

    frappe.call({
        method: "frappe.client.get_list",
        args: {
            doctype: "Duty Assignment",
            fields: ["name"],
            limit_page_length: 0
        },
        callback: async function (r) {

            let assignments = r.message || [];

            let events = await load_events(assignments);

            render_calendar(events);
        }
    });
}


/* ---------------------------
   SMALL CACHED FETCH HELPER
   (avoids fetching the same Employee / Crew again for every assignment)
----------------------------*/
const _doc_cache = {};

async function get_doc_cached(doctype, name) {
    if (!name) return null;
    const key = `${doctype}::${name}`;
    if (!(key in _doc_cache)) {
        _doc_cache[key] = frappe.call({
            method: "frappe.client.get",
            args: { doctype, name }
        }).then(r => r.message || null).catch(() => null);
    }
    return _doc_cache[key];
}


/* ---------------------------
   LOAD EVENTS (Crew + Working Days logic)
----------------------------*/
async function load_events(assignments) {

    let events = [];

    for (let a of assignments) {

        let doc = await get_doc_cached("Duty Assignment", a.name);
        if (!doc) continue;

        let rows = doc.branch_schedule_assignment || [];

        let practitioner = doc[DA_PRACTITIONER_FIELD];
        let employee_name = doc[DA_NAME_FIELD] || practitioner || doc.name;
        let working_map = new Map();

        /* ---------------------------
           Practitioner → Employee → Crew → Working Days
        ----------------------------*/
        let prac_doc = await get_doc_cached("Healthcare Practitioner", practitioner);

        if (prac_doc) {
            employee_name = doc[DA_NAME_FIELD] || prac_doc.practitioner_name || practitioner;
        }

        let employee = prac_doc && prac_doc.employee;

        if (employee) {

            let emp_doc = await get_doc_cached("Employee", employee);

            if (emp_doc) {
                if (emp_doc.crew) {
                    let crew = await get_doc_cached("Crew", emp_doc.crew);

                    if (crew && crew.working_days) {
                        crew.working_days.forEach(w => {
                            working_map.set(w.date, w.shift_type);
                        });
                    }
                }
            }
        }

        /* ---------------------------
           BUILD EVENTS
        ----------------------------*/
        rows.forEach(r => {

            if (!r.date) return;

            // skip non-working days
            if (working_map.size > 0 && !working_map.has(r.date)) return;

            let shift = working_map.get(r.date) || "";

            events.push({
                id: `${doc.name}-${r.date}-${r.branch}`,

                start: `${r.date}T08:00:00`,
                end: `${r.date}T17:00:00`,

                title: `${employee_name} • ${r.branch}${shift ? " • " + shift : ""}`,

                extendedProps: {
                    employee_id: practitioner,
                    employee_name: employee_name,
                    branch: r.branch
                },

                backgroundColor: get_color(doc.name),
                borderColor: "#ffffff",
                textColor: "#1e3a8a"
            });
        });
    }

    return events;
}


/* ---------------------------
   COLOR SYSTEM (BLUE / PINK / WHITE ONLY)
----------------------------*/
function get_color(id) {

    let colors = [
        "#bfdbfe",
        "#fbcfe8",
        "#ffffff",
        "#dbeafe",
        "#f9a8d4"
    ];

    return colors[Math.abs(hashCode(id)) % colors.length];
}

function hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return hash;
}


/* ---------------------------
   RENDER CALENDAR
----------------------------*/
function render_calendar(events) {

    let ALL_EVENTS = events;
    let calendarEl = document.getElementById('calendar');

    let calendar = new FullCalendar.Calendar(calendarEl, {

        initialView: 'timeGridDay',

        headerToolbar: {
            left: 'prev,next today',
            center: 'title',
            right: 'timeGridDay,timeGridWeek'
        },

        events: events,

        editable: true,
        selectable: true,

        slotMinTime: "08:00:00",
        slotMaxTime: "18:00:00",
        slotDuration: "00:15:00",

        height: "auto",

        dateClick: function (info) {
            frappe.show_alert("Clicked " + info.dateStr);
        },

        eventDrop: function () {
            frappe.show_alert("Moved event");
        }
    });

    calendar.render();


    /* ---------------------------
       FILTER LOGIC
    ----------------------------*/
    function apply_filters() {

        let service_unit = $("#service_unit_filter").val();
        let employee = $("#employee_filter").val();

        let filtered = ALL_EVENTS.filter(e => {

            let ok_service = true;
            let ok_employee = true;

            if (service_unit) {
                ok_service = e.extendedProps.branch === service_unit;
            }

            if (employee) {
                ok_employee = e.extendedProps.employee_id === employee;
            }

            return ok_service && ok_employee;
        });

        calendar.removeAllEvents();
        calendar.addEventSource(filtered);
    }

    $("#service_unit_filter, #employee_filter").on("change", apply_filters);


    /* ---------------------------
       POPULATE FILTERS
    ----------------------------*/
    let service_units = [...new Set(events.map(e => e.extendedProps.branch))];

    let employee_map = new Map();

    events.forEach(e => {
        if (e.extendedProps.employee_id) {
            employee_map.set(
                e.extendedProps.employee_id,
                e.extendedProps.employee_name
            );
        }
    });

    service_units.forEach(s => {
        if (s) {
            $("#service_unit_filter").append(`<option value="${s}">${s}</option>`);
        }
    });

    employee_map.forEach((name, id) => {
        $("#employee_filter").append(`<option value="${id}">${name}</option>`);
    });


    /* ---------------------------
       🎨 CLINIC UI (BLUE / PINK / WHITE)
    ----------------------------*/
    frappe.dom.set_style(`

        #calendar {
            padding: 14px;
            background: #ffffff;
            border-radius: 12px;
        }

        .fc {
            font-family: Inter, Arial;
            font-size: 14px;
        }

        .fc-toolbar {
            background: #2563eb;
            padding: 12px;
            border-radius: 10px;
        }

        .fc-toolbar-title {
            color: #fff !important;
            font-size: 18px;
            font-weight: 700;
        }

        .fc-button {
            background: #fff !important;
            color: #2563eb !important;
            border: none !important;
            font-weight: 600;
        }

        .fc-button:hover {
            background: #dbeafe !important;
        }

        .fc-col-header-cell {
            background: #eff6ff;
            color: #1e3a8a;
            font-weight: 700;
        }

        .fc-timegrid-axis {
            background: #f8fafc;
            color: #1e3a8a;
        }

        .fc-event {
            border-radius: 10px !important;
            font-weight: 600;
            color: #1e3a8a !important;
            box-shadow: 0 2px 6px rgba(37,99,235,0.15);
        }

        .fc-timegrid-slot {
            height: 30px !important;
        }
    `);
}