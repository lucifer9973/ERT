# ERT Emergency Response Team — Complete Feature Documentation

## Executive Summary

This document provides a comprehensive overview of all features, options, uses, and capabilities of the ERT (Emergency Response Team) console application. The system is designed for fast-paced emergency operations, providing a complete incident management, team coordination, and real-time alerting platform.

---

## Table of Contents

1. [System Overview](#system-overview)
2. [User Roles & Authentication](#user-roles--authentication)
3. [Navigation & Interface](#navigation--interface)
4. [Command Wall (/display)](#command-wall-display)
5. [IC Console (/ic)](#ic-console-ic)
6. [Team Lead Console (/lead)](#team-lead-console-lead)
7. [Responder View (/responder)](#responder-view-responder)
8. [Admin Console (/admin)](#admin-console-admin)
9. [Directory (/directory)](#directory-directory)
10. [Shifts (/shifts)](#shifts-shifts)
11. [Check-in Kiosk (/kiosk)](#check-in-kiosk-kiosk)
12. [Audit & History (/audit)](#audit--history-audit)
13. [Reports & Exports (/reports)](#reports--exports-reports)
14. [Alarm & Alert System](#alarm--alert-system)
15. [Backend API Reference](#backend-api-reference)
16. [Data Models](#data-models)
17. [Seed Data](#seed-data)
18. [Configuration](#configuration)
19. [Security & Permissions](#security--permissions)
20. [Offline & Sync](#offline--sync)

---

## System Overview

The ERT application is a full-stack emergency response management system consisting of:

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + Radix UI + Lucide Icons
- **Backend**: FastAPI + MongoDB (Motor/PyMongo)
- **Database**: MongoDB with collections for users, sessions, teams, personnel, incidents, alerts, punch events, audit logs, shifts, sites, and escalation policies

The system enables:
- Real-time incident dispatch and tracking
- Multi-level escalation policies
- Team readiness monitoring
- QR-based check-in/check-out
- Comprehensive audit trail
- Report generation and export
- Shift scheduling and handover
- Voice announcements (PA system simulation)
- Offline-capable punch queue

---

## User Roles & Authentication

### Available Roles

| Role | Label | Access Level | Home Route |
|------|-------|--------------|------------|
| `SYSTEM_ADMIN` | System Administrator | Full system access | `/admin` |
| `IC_OPERATOR` | Incident Commander | Incident dispatch, escalation, resolution | `/ic` |
| `TEAM_LEAD` | Team Lead | Team management, member presence, team alarms | `/lead` |
| `RESPONDER` | ERT Responder | Personal status, alarm acknowledgment | `/responder` |
| `COMMAND_DISPLAY` | Command Centre Display | Read-only command wall | `/display` |

### Authentication Flow

1. **Login** (`/login`):
   - Username + PIN authentication
   - Demo personas available for quick access
   - httpOnly cookie session management
   - 5-minute session timeout
   - Optional offline mock mode for UI demo

2. **Session Management**:
   - Cookie-based sessions (`ert_session`)
   - Auto-logout on session expiry
   - Role-based route protection
   - Automatic redirect to role-specific home page

3. **Demo Personas** (PIN: 1234):
   - `admin@ert.demo` — System Administrator
   - `ic@ert.demo` — Incident Commander (Priya Sharma)
   - `lead@ert.demo` — Team Lead (Vikram Rao, Firefighting Team)
   - `responder@ert.demo` — Responder (Ananya Iyer, Evacuation Team)
   - `display@ert.demo` — Command Display

### Role-Based Access Control

- **SYSTEM_ADMIN**: Can access all features including admin console, team/personnel management, escalation policies
- **IC_OPERATOR**: Can dispatch incidents, escalate, resolve, view audit, generate reports
- **TEAM_LEAD**: Can manage team member presence, acknowledge team alarms, view team punches
- **RESPONDER**: Can update own presence, acknowledge own alarms, view own punches, use kiosk
- **COMMAND_DISPLAY**: Read-only access to command wall

---

## Navigation & Interface

### Global Navigation (AppShell)

All console pages share a consistent header with:

- **ERT Logo**: Links to role home
- **Navigation Tabs**:
  - Command wall (`/display`) — All roles
  - IC console (`/ic`) — IC_OPERATOR, SYSTEM_ADMIN
  - Team lead (`/lead`) — TEAM_LEAD, SYSTEM_ADMIN
  - My status (`/responder`) — RESPONDER, SYSTEM_ADMIN
  - Admin (`/admin`) — SYSTEM_ADMIN only
  - Directory (`/directory`) — All roles
  - Shifts (`/shifts`) — SYSTEM_ADMIN, IC_OPERATOR, TEAM_LEAD
  - Check-in (`/kiosk`) — All operational roles
  - Audit (`/audit`) — SYSTEM_ADMIN, IC_OPERATOR
  - Reports (`/reports`) — SYSTEM_ADMIN, IC_OPERATOR

- **Status Indicators**:
  - Online/Offline toggle (simulates network status)
  - Live clock (IST timezone)
  - Current user name and role
  - Sign out button

- **Alarm Banner**: Appears below header when unacked alerts exist (see [Alarm & Alert System](#alarm--alert-system))

### Design System

- **Fonts**: System font stack (SF Pro on Apple devices, Segoe UI on Windows)
- **Colors**: Warm neutral background, dark text, red accent for alarms
- **Components**: Radix UI primitives with custom styling
- **Icons**: Lucide React icon library
- **Responsive**: Mobile-first design with breakpoints for desktop

---

## Command Wall (/display)

**Purpose**: Live monitoring dashboard for command centre displays. Read-only view of active incidents, team readiness, and recent activity.

### Features

#### Header
- Live clock with IST timezone
- Quick alarm buttons (featured grid)
- Exit button

#### Presence Summary Bar
- Visual grid showing all presence states with counts:
  - On Site, Available, Deployed, Unavailable, Off Duty, Checked Out
- Color-coded indicators
- Real-time updates every 10 seconds

#### Active Incidents Section
- List of all active/escalated incidents
- Sorted by priority (CRITICAL → HIGH → MEDIUM → LOW)
- Each incident card shows:
  - Incident reference (INC-XXX)
  - Priority badge
  - Escalation level
  - Incident type and location
  - Time since dispatch
  - Acknowledgement progress bar
  - Voice announcement button (PA simulation)
- Empty state: "Site nominal" when no incidents

#### Awaiting Acknowledgement Panel
- Lists unacked alerts (top 5 shown)
- Shows recipient name, incident ref, type, priority
- Escalation indicator
- Count of additional unacked alerts

#### Recent Movement Panel
- Shows last 6 punch events
- Green dot for IN, gray dot for OUT
- Personnel name, punch type, timestamp
- Daily check-in count

#### Team Readiness Sidebar
- All active teams with readiness indicator
- Ideal headcount vs on-shift count
- Ready and deployed member counts
- Color-coded readiness status (IDEAL, NON_IDEAL, CRITICAL)
- Progress bar visualization

#### Quick Alarm Section
- 4 featured quick alarm buttons:
  - Medical (CRITICAL)
  - Fire (CRITICAL)
  - Gas leak (CRITICAL)
  - Security (HIGH)
- Each shows icon, type, and priority
- One tap sounds alarm for all ERT members
- Confirmation dialog before dispatch

---

## IC Console (/ic)

**Purpose**: Primary incident command interface for dispatching alarms, tracking responses, and managing incidents.

### Features

#### Dashboard Metrics
- Active incidents count
- Unacked alerts count
- Available/On-site personnel count
- Deployed personnel count
- Critical teams count

#### Tabs

##### 1. Raise Alarm Tab

**Quick Alarm Card**:
- 4 preset buttons for instant dispatch
- Medical, Fire, Gas leak, Security
- Site-wide targeting
- High/Critical priority
- Optional voice announcement toggle

**Guided Dispatch Form** (3 steps):

**Step 1: What happened**
- Incident type input (free text or preset chips)
- Location dropdown with options:
  - Site-wide, Lobby, Ground Floor
  - 1st Floor through 14th Floor
  - Rooftop
- Preset types: Fire, Medical emergency, Gas leak, Security incident, Chemical spill, Structural collapse

**Step 2: Who responds**
- Target mode selector (segmented control):
  - **All ERT**: Alert all active personnel
  - **Teams**: Select specific teams
  - **People**: Select individual members
- Team selection with readiness indicators
- Personnel search and multi-select
- Member list shows name, code, team, skills

**Step 3: PA announcement**
- Textarea for custom announcement
- "Use template" button generates default script
- "Preview" button plays voice announcement
- Auto-announcement toggle

**Review & Send**:
- Summary card showing:
  - Incident type and location
  - Target mode and count
  - Priority level
  - Announcement preview
- "Sound the alarm" button (disabled until form complete)
- Validation messages for missing fields

##### 2. Response Tracker Tab

**Incident List**:
- All active incidents
- Click to view details
- Shows ref, type, location, priority, status
- Acknowledgement count vs total alerts
- Escalation level

**Incident Detail View**:
- Full incident information
- Alert list with per-person status:
  - Name, code, team
  - Acknowledgement status
  - Escalation status
  - Timestamp
- Acknowledgement progress bar
- Escalate button (increments escalation level)
- Resolve button (stands down deployed members)
- Voice announcement replay

**Auto-refresh**: Polls every 4 seconds for real-time updates

---

## Team Lead Console (/lead)

**Purpose**: Team-specific management interface for crew readiness and alarm acknowledgment.

### Features

#### Dashboard Metrics
- Team readiness indicator
- On-shift count
- Ready count
- Deployed count
- Roster size
- Open alarms count

#### Quick Alarm Section
- Custom presets for team:
  - All hands (HIGH)
  - Medical (CRITICAL)
  - Fire (CRITICAL)
  - Security (HIGH)
- Targets only the team lead's team
- Location defaults to team name

#### Crew Status Board
- Table of all team members
- Columns:
  - Member name and role
  - Employee code
  - Skills (up to 2 shown)
  - Presence status (dropdown to change)
  - Last punch time
- Team lead can update member presence
- Presence options: Available, On site, Unavailable, Off duty

#### Team Punch Feed
- Recent punch events for the team
- Green dot for IN, gray for OUT
- Personnel name, punch type, timestamp
- Link to kiosk

#### Team Alarms Panel
- All alerts for the team
- Shows:
  - Incident ref and type
  - Priority badge
  - Recipient name
  - Acknowledgement status
  - Escalation status
  - Timestamp
- "Ack" button for team lead to acknowledge on behalf of members

#### Command Notes
- Displays team status note if set by admin
- Amber highlighted for visibility

---

## Responder View (/responder)

**Purpose**: Personal status and alarm acknowledgment interface for individual ERT members.

### Features

#### Network Status Bar
- Online/Offline indicator
- Queued actions count
- "Sync queue" button to flush offline actions

#### My Alarms Card
- Prominent red header when unacked alarms exist
- Shows count of open vs total alarms
- Each alarm displays:
  - Priority badge
  - Incident ref and type
  - Location
  - Instructions (if provided)
  - Acknowledgement status
  - Timestamp
  - Escalation indicator
- Action buttons:
  - **Acknowledge & deploy** (marks as deployed)
  - **Acknowledge only** (marks acknowledged but not deployed)
- Unacked alarms sorted first, then by priority

#### QR ID Card
- Digital pass with QR code
- Contains employee code
- Shows name, team, role
- Used for kiosk check-in

#### Set My Availability
- Presence selector buttons:
  - Available
  - On site
  - Unavailable
  - Off duty
- Selected state highlighted
- Disabled when already selected

#### Punch In/Out Button
- Toggles between punch in and punch out
- Uses employee code for scan
- Works offline (queues punch)

#### My Punch History
- Last 8 punch events
- Timestamp and method
- IN/OUT indicator

#### Current Status Card
- Presence status
- Team name
- Skills list
- Last punch timestamp

#### Emergency Call Button
- SOS button for personal emergency
- Targets own team or all ERT
- Critical priority
- Location defaults to team name

---

## Admin Console (/admin)

**Purpose**: System administration for teams, personnel, escalation policies, and audit.

### Features

#### Dashboard Readout
- On-site count
- Available count
- Deployed count
- Unavailable count
- Off-duty count
- Checked-out count
- Open incidents count
- Unacked alerts count

#### Tabs

##### 1. Operating Overview
- Team readiness table
- All teams with:
  - Team name and code
  - Readiness indicator
  - On-shift vs ideal headcount
  - Ready and deployed counts
  - Progress bar
- Critical teams warning
- Link to command wall

##### 2. Personnel Tab
- Searchable personnel table
- Filters:
  - Team dropdown
  - Presence dropdown
  - Text search (name, code, role)
- Columns:
  - Member name and contact
  - Employee code (click to copy)
  - Team
  - Role title
  - Skills (up to 2 shown)
  - Presence (dropdown to change)
  - Last punch time
  - QR button (view digital pass)
- Add personnel dialog:
  - Name, team, role title
  - Phone, email
  - Skills (comma-separated)
  - Auto-generates employee code

##### 3. Teams Tab
- Team management table
- Columns:
  - Team name and code
  - Description
  - Ideal headcount
  - Critical minimum
  - Color
  - Active status
  - Readiness indicator
- Edit team dialog:
  - Name, code (max 6 chars)
  - Description
  - Ideal headcount
  - Critical minimum
  - Color picker
  - Status note
  - Active toggle
- Provision team button
- Retire/reactivate teams

##### 4. Escalation Policies Tab
- List of escalation policies
- Create/edit/delete policies
- Policy configuration:
  - Name and description
  - Incident priorities (which priorities trigger policy)
  - Steps array with:
    - Step number
    - Target (TEAM_LEAD, IC, ALL_TEAMS, CUSTOM)
    - Timeout minutes
    - Notification channels (PUSH, SMS, EMAIL, VOICE)
  - Default timeout
  - Enabled toggle
- Team-specific escalation config:
  - Override policy per team
  - Custom steps
  - Ack timeout
  - Auto-escalate toggle
  - Notify team lead/IC toggles

##### 5. Audit Trail Tab
- Recent audit entries (last 12)
- Shows timestamp, actor, action, entity
- Link to full audit page

---

## Directory (/directory)

**Purpose**: Searchable roster of all ERT personnel with readiness overview.

### Features

#### Team Readiness Cards
- Grid of all active teams
- Each card shows:
  - Team code and name
  - Readiness indicator
  - On-shift vs ideal headcount
  - Ready count
  - Progress bar

#### Personnel Table
- Searchable and filterable roster
- Filters:
  - Text search (name, code, role, skills, team)
  - Team dropdown
  - Presence dropdown
- Presence count badges (clickable filters)
- Columns:
  - Member name and contact
  - Employee code (click to copy)
  - Team
  - Role title
  - Skills (up to 2 shown, +N for more)
  - Presence status
  - Last punch time
  - QR button (view digital pass)

#### QR Pass Dialog
- Shows digital ERT pass
- QR code for kiosk scanning
- Contains employee code
- Simulated credential notice

---

## Shifts (/shifts)

**Purpose**: Shift scheduling, crew assignment, and handover management.

### Features

#### Dashboard Metrics
- Active shifts count
- Scheduled shifts count
- Upcoming 48h shifts count
- Handover due count

#### Tabs

##### 1. All Shifts Tab
- Filterable shift table
- Filters:
  - Status (SCHEDULED, ACTIVE, COMPLETED, CANCELLED)
  - Team
  - Site
- Columns:
  - Shift name and code
  - Time window
  - Team
  - Site
  - Crew count
  - Status badge
  - Actions (edit, handover)

##### 2. Upcoming Tab
- Shifts starting in next 48 hours
- Same table format

##### 3. Handover Due Tab
- Shifts ending in next 2 hours
- Highlighted cards with "Initiate handover" button
- Shows end time and assigned count

##### 4. Sites Tab
- Site management table
- Columns:
  - Site name and address
  - Code
  - Timezone
  - Active status
  - Edit button

#### Shift Creation/Edit Dialog
- Name and code
- Description
- Site selection
- Team selection
- Start and end time (datetime picker)
- Timezone
- Assigned personnel (multi-select)
- Conflict detection:
  - Team/site overlap check
  - Personnel availability check
- Status: SCHEDULED on creation

#### Site Management Dialog
- Name and code
- Description
- Address
- Timezone
- Active toggle

#### Handover Dialog
- Select outgoing personnel (from assigned crew)
- Select incoming personnel (optional)
- Handover notes
- Records handover event
- Updates shift assignment if incoming provided

---

## Check-in Kiosk (/kiosk)

**Purpose**: QR-based check-in/check-out terminal for ERT members.

### Features

#### Header
- Live clock
- Online/Offline status
- Exit button

#### Main Scan Interface
- Large input field for employee code or QR scan
- Auto-focus on load
- Uppercase auto-conversion
- "Scan" button
- Demo pass buttons (click to fill code)

#### Scan Result Display
- Shows personnel name and code
- Punch type (IN/OUT)
- Timestamp
- Team name
- Presence status after punch
- User who performed punch
- Checkmark confirmation

#### Offline Mode
- Scans queued locally when offline
- "Queued" indicator with count
- Auto-sync when connection restored
- Original timestamp preserved

#### Kiosk Status Card
- Signal status (Online/Offline)
- Queued scans count
- Active teams count
- Roster size

#### Recent Scans Feed
- Last 6 punch events
- Personnel name and team
- Punch type and timestamp
- Method (QR_SIM, etc.)
- Offline replay indicator

#### Team Check-in Load
- All teams with:
  - Team name
  - On-shift vs ideal headcount
  - Progress bar
  - Readiness indicator

#### Offline Behavior Note
- Explanation of queue and replay mechanism

---

## Audit & History (/audit)

**Purpose**: Immutable audit trail of all system actions.

### Features

#### Dashboard Metrics
- Total entries count
- Filtered count
- Latest activity timestamp

#### Filters
- Text search (actor, details, action, entity ID)
- Action dropdown (all unique actions)
- Entity type dropdown (all unique entity types)

#### Audit Table
- Columns:
  - Timestamp (formatted)
  - Actor name and role
  - Action (human-readable)
  - Entity type and ID
  - Details
- Pagination (25 per page)
- Prev/Next buttons

#### Export
- Export CSV button
- Downloads filtered results as CSV
- Filename: `ert-audit-YYYY-MM-DD.csv`

#### Audit Integrity Note
- Append-only design
- Corrections recorded as new events
- Accountable timeline for all actions

---

## Reports & Exports (/reports)

**Purpose**: Generate and export reports for attendance, incidents, alerts, audit, and readiness.

### Features

#### Filters
- Date range (from/to)
- Team selection
- Personnel selection
- Incident selection
- Alert status (All, Acknowledged, Unacknowledged)
- Punch type (All, Punch In, Punch Out)
- Reset button

#### Report Types (Tabs)

##### 1. Attendance Report
- Punch events data
- Columns: timestamp, personnel, code, team, type, method, offline flag
- Stats: punch in count, punch out count, unique personnel, total events

##### 2. Incidents Report
- Incident data
- Columns: ref, type, location, priority, status, created, createdBy, targetMode, alerts, acknowledged, escalationLevel
- Stats: total, active, escalated, resolved

##### 3. Alerts Report
- Alert data
- Columns: timestamp, incident, type, priority, recipient, team, status, escalated, ackTime
- Stats: total, acknowledged, unacknowledged, escalated

##### 4. Audit Report
- Audit entries data
- Columns: timestamp, actor, role, action, entity, entityId, details
- Filtered by date range and personnel

##### 5. Readiness Report
- Team readiness data (fetched separately)
- Columns: team, code, ideal, onShift, ready, deployed, status

#### Export Options
- **CSV**: Comma-separated values
- **Excel**: XLSX format using SheetJS
- **PDF**: Landscape A4 with jsPDF + autotable
- **Print**: Browser print dialog
- **Preview**: Modal with report preview

#### Report Actions
- Print button
- Preview button
- CSV export
- Excel export
- PDF export
- All exports include generation timestamp and record count

---

## Alarm & Alert System

### How It Works

#### Alarm Dispatch
1. IC/Team Lead/Responder triggers alarm via:
   - Quick alarm button (preset)
   - Guided dispatch form
   - SOS button (responder emergency)
2. Backend creates `Incident` record with unique ref (INC-XXX)
3. Backend creates `Alert` records for each targeted personnel
4. Alerts are stored in MongoDB `alerts` collection

#### Real-time Notification
1. Frontend polls `/incidents/alerts` every 5-6 seconds
2. `AlarmBanner` component appears when unacked alerts exist
3. WebAudio siren plays (two-tone: 620Hz ↔ 880Hz)
4. Banner shows:
   - Alert count
   - Incident ref
   - Type
   - Priority badge
   - Location
   - Acknowledge button
   - Details link
   - Mute toggle

#### Acknowledgment Flow
1. User clicks "Acknowledge" on banner or responder page
2. Backend marks alert as `acknowledged: true` with timestamp
3. If `deploy: true`, sets personnel presence to `DEPLOYED`
4. Audit log entry created
5. Incident `ack_count` incremented

#### Escalation
1. Manual escalation by IC/Team Lead:
   - Increments `escalation_level` (max 3)
   - Sets incident status to `ESCALATED`
   - Flags all unacked alerts as `escalated: true`
2. Auto-escalation (background job every 30s):
   - Checks alerts with `next_escalation_at` in past
   - Applies escalation policy steps
   - Creates new alerts for escalation targets
   - Default policy: Team Lead (5min) → IC (10min) → All Teams (15min)

#### Voice Announcement
- Uses Web Speech API (`speechSynthesis`)
- Triggered by:
  - Auto-announcement on incident creation (toggleable)
  - "Test PA" button on IC console
  - "Preview" button in PA announcement step
  - Voice button on command wall incident cards
- Announcement text generated from template or custom input

#### Sound System
- WebAudio API (no audio files needed)
- Two-tone siren: 620Hz ↔ 880Hz square wave
- 420ms phase switching
- Volume: 0.12 gain
- Mute toggle persisted in localStorage
- Requires user gesture to start (browser autoplay policy)

---

## Backend API Reference

### Base URL
- Development: `http://localhost:8001`
- API prefix: `/api`

### Authentication Endpoints

#### POST `/api/auth/login`
- Login with username and PIN
- Returns User object
- Sets httpOnly session cookie

#### POST `/api/auth/logout`
- Clears session cookie
- Logs out user

#### GET `/api/auth/me`
- Returns current user
- Requires valid session

#### GET `/api/auth/personas`
- Returns list of demo personas
- No authentication required

### Overview Endpoints

#### GET `/api/overview`
- Returns aggregated operational overview
- Includes:
  - Presence counts
  - Team readiness
  - Active incidents
  - Unacked alerts count
  - Checked-in today count
  - Recent audit entries
  - Recent punch events

### Teams Endpoints

#### GET `/api/teams`
- List all teams with readiness
- Query params: `active_only` (bool)

#### POST `/api/teams`
- Create new team (SYSTEM_ADMIN only)
- Body: TeamCreate

#### PATCH `/api/teams/{team_id}`
- Update team (SYSTEM_ADMIN only)
- Body: TeamUpdate

### Personnel Endpoints

#### GET `/api/personnel`
- List all personnel
- Query params: `team_id`, `presence`, `q` (search)

#### GET `/api/personnel/{personnel_id}`
- Get single personnel

#### GET `/api/personnel/{personnel_id}/punches`
- Get punch history for personnel

#### POST `/api/personnel`
- Create personnel (SYSTEM_ADMIN, IC_OPERATOR)
- Auto-generates employee code

#### PATCH `/api/personnel/{personnel_id}`
- Update personnel
- Role-based permissions:
  - SYSTEM_ADMIN: Full access
  - TEAM_LEAD: Presence only for own team
  - RESPONDER: Presence only for self

### Punch Endpoints

#### POST `/api/punch/scan`
- Scan QR/employee code
- Toggles IN/OUT based on current presence
- Supports offline queue replay

#### GET `/api/punch/events`
- Recent punch events
- Query params: `limit`

### Incidents Endpoints

#### GET `/api/incidents`
- List all incidents
- Query params: `status`

#### POST `/api/incidents`
- Create incident and dispatch alerts
- Roles: IC_OPERATOR, SYSTEM_ADMIN, TEAM_LEAD, RESPONDER
- Body: IncidentCreate

#### GET `/api/incidents/{incident_id}`
- Get incident with alerts

#### GET `/api/incidents/alerts`
- List alerts
- Query params: `scope` (all/mine/team), `incident_id`, `state`, `limit`

#### POST `/api/incidents/alerts/{alert_id}/ack`
- Acknowledge alert
- Body: `{ deploy: boolean }`
- Roles: RESPONDER, TEAM_LEAD, IC_OPERATOR, SYSTEM_ADMIN

#### POST `/api/incidents/{incident_id}/escalate`
- Escalate incident
- Roles: IC_OPERATOR, SYSTEM_ADMIN, TEAM_LEAD (own team only)

#### POST `/api/incidents/{incident_id}/resolve`
- Resolve incident
- Roles: IC_OPERATOR, SYSTEM_ADMIN
- Stands down deployed members

### Audit Endpoints

#### GET `/api/audit`
- List audit entries
- Query params: `action`, `entity_type`, `limit`
- Roles: SYSTEM_ADMIN, IC_OPERATOR

### Escalation Endpoints

#### GET `/api/escalation/policies`
- List escalation policies
- Roles: SYSTEM_ADMIN, IC_OPERATOR

#### POST `/api/escalation/policies`
- Create policy (SYSTEM_ADMIN)

#### PATCH `/api/escalation/policies/{policy_id}`
- Update policy (SYSTEM_ADMIN)

#### DELETE `/api/escalation/policies/{policy_id}`
- Delete policy (SYSTEM_ADMIN)

#### GET `/api/escalation/team-config/{team_id}`
- Get team escalation config
- Roles: SYSTEM_ADMIN, TEAM_LEAD, IC_OPERATOR

#### PATCH `/api/escalation/team-config/{team_id}`
- Update team config
- Roles: SYSTEM_ADMIN, TEAM_LEAD

#### POST `/api/escalation/check-now`
- Manually trigger escalation check
- Roles: SYSTEM_ADMIN, IC_OPERATOR

### Shifts Endpoints

#### GET `/api/shifts`
- List shifts
- Query params: `status`, `team_id`, `site_id`, `from_date`, `to_date`, `limit`

#### POST `/api/shifts`
- Create shift
- Roles: SYSTEM_ADMIN, IC_OPERATOR, TEAM_LEAD
- Checks for conflicts

#### GET `/api/shifts/{shift_id}`
- Get single shift

#### PATCH `/api/shifts/{shift_id}`
- Update shift
- Checks for conflicts

#### POST `/api/shifts/{shift_id}/handover`
- Record handover
- Roles: TEAM_LEAD, IC_OPERATOR, SYSTEM_ADMIN

#### GET `/api/shifts/upcoming`
- Upcoming shifts
- Query params: `hours`, `team_id`, `site_id`

#### GET `/api/shifts/handover-due`
- Shifts needing handover (ending in next 2 hours)

#### GET `/api/shifts/sites`
- List sites
- Query params: `active_only`

#### POST `/api/shifts/sites`
- Create site (SYSTEM_ADMIN)

#### PATCH `/api/shifts/sites/{site_id}`
- Update site (SYSTEM_ADMIN)

---

## Data Models

### User
```typescript
{
  id: string;
  username: string;
  name: string;
  role: Role;
  personnel_id: string | null;
  team_id: string | null;
}
```

### Persona
```typescript
{
  username: string;
  pin: string;
  name: string;
  role: Role;
  role_title: string;
}
```

### Team
```typescript
{
  id: string;
  name: string;
  code: string; // max 6 chars
  description: string;
  icon: string;
  color: string;
  ideal_headcount: number;
  critical_min: number;
  status_note: string | null;
  active: boolean;
  order: number;
  created_at: string;
}
```

### TeamReadiness
```typescript
{
  team: Team;
  on_shift: number;
  deployed: number;
  ready: number;
  indicator: "IDEAL" | "NON_IDEAL" | "CRITICAL";
}
```

### Personnel
```typescript
{
  id: string;
  name: string;
  employee_code: string; // ERT-XXXX
  team_id: string | null;
  role_title: string;
  phone: string;
  email: string;
  presence: Presence;
  skills: string[];
  active: boolean;
  last_punch_at: string | null;
}
```

### Presence States
- `ON_SITE`: Currently on site
- `AVAILABLE`: Available for deployment
- `DEPLOYED`: Currently deployed to incident
- `UNAVAILABLE`: Not available
- `OFF_DUTY`: Off duty
- `CHECKED_OUT`: Checked out (not on shift)

### Incident
```typescript
{
  id: string;
  ref: string; // INC-XXX
  type: string;
  location: string;
  instructions: string;
  priority: Priority;
  status: "ACTIVE" | "ESCALATED" | "RESOLVED";
  announcement_text: string;
  target_mode: "ALL" | "TEAMS" | "PEOPLE";
  team_ids: string[];
  personnel_ids: string[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  resolved_at: string | null;
  escalation_level: number; // 0-3
  ack_count: number;
  alert_count: number;
  escalation_policy_id: string | null;
  last_escalation_at: string | null;
  next_escalation_at: string | null;
}
```

### Alert
```typescript
{
  id: string;
  incident_id: string;
  incident_ref: string;
  incident_type: string;
  priority: Priority;
  to_personnel_id: string;
  to_name: string;
  team_id: string | null;
  acknowledged: boolean;
  acknowledged_at: string | null;
  escalated: boolean;
  escalation_step: number;
  escalated_at: string | null;
  escalated_by: string | null;
  escalation_target: EscalationTarget | null;
  created_at: string;
}
```

### PunchEvent
```typescript
{
  id: string;
  personnel_id: string;
  personnel_name: string;
  team_id: string | null;
  type: "IN" | "OUT";
  method: string; // QR_SIM, etc.
  timestamp: string;
  by_user: string;
  note: string;
  offline_queued: boolean;
}
```

### AuditEntry
```typescript
{
  id: string;
  timestamp: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
}
```

### Shift
```typescript
{
  id: string;
  name: string;
  code: string;
  description: string;
  site_id: string | null;
  team_id: string | null;
  start_time: string;
  end_time: string;
  timezone: string;
  required_roles: Record<string, number>;
  assigned_personnel: string[];
  status: "SCHEDULED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
  handover_notes: string;
  created_at: string;
  updated_at: string;
}
```

### Site
```typescript
{
  id: string;
  name: string;
  code: string;
  description: string;
  address: string;
  timezone: string;
  active: boolean;
  created_at: string;
}
```

### EscalationPolicy
```typescript
{
  id: string;
  name: string;
  description: string;
  incidentPriorities: Priority[];
  steps: EscalationStep[];
  defaultTimeoutMinutes: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}
```

### EscalationStep
```typescript
{
  step: number;
  target: "TEAM_LEAD" | "IC" | "ALL_TEAMS" | "CUSTOM";
  targetTeamIds?: string[];
  targetPersonnelIds?: string[];
  timeoutMinutes: number;
  notifyVia: ("PUSH" | "SMS" | "EMAIL" | "VOICE")[];
}
```

---

## Seed Data

### Default Teams (8 teams)
1. **Firefighting Team** (FFT) — 8 ideal, 4 critical
2. **Search & Rescue** (SAR) — 6 ideal, 3 critical
3. **Evaluation/Evacuation** (EVAC) — 10 ideal, 5 critical
4. **Assembly Area Management** (ASM) — 6 ideal, 3 critical
5. **First Aid & Medical Triage** (MED) — 6 ideal, 3 critical
6. **Traffic & Access Control** (TRF) — 4 ideal, 2 critical
7. **Technical & Utilities** (TECH) — 4 ideal, 2 critical
8. **Salvage & Asset Protection** (SLV) — 4 ideal, 2 critical

### Default Personnel (50 members)
- Distributed across 8 teams
- Various presence states for demo
- Employee codes: ERT-0101 through ERT-0803

### Default Users (5 demo accounts)
- Admin, IC, Team Lead, Responder, Command Display
- All use PIN: 1234

### Seed Incident
- INC-001: Fire/Smoke at Tower B Level 12
- Targeted at Firefighting + Evacuation teams
- 6 alerts acknowledged, 1 escalated
- Active status with escalation level 1

---

## Configuration

### Environment Variables (.env)
```
MONGO_URL=mongodb://127.0.0.1:27017
DB_NAME=ert_console
APP_TZ=UTC
CORS_ORIGINS=http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173
```

### Frontend Configuration
- **Port**: 3000 (Vite dev server)
- **API Proxy**: `/api` → `http://localhost:8001`
- **Alias**: `@/*` → `src/*`

### Backend Configuration
- **Port**: 8001 (Uvicorn)
- **Database**: MongoDB
- **Session TTL**: 5 minutes
- **Escalation Check Interval**: 30 seconds

---

## Security & Permissions

### Authentication
- httpOnly cookie sessions
- PIN-based authentication (demo)
- Session expiry after 5 minutes
- Role-based route protection

### Authorization
- Role-based access control on all endpoints
- Team leads can only manage own team
- Responders can only update own presence
- Admins have full access
- Command display is read-only

### Data Protection
- Audit trail for all actions
- Append-only audit log
- No personal data in demo
- Simulation data only (not for real emergencies)

---

## Offline & Sync

### Offline Capability
- Punch scans can be queued offline
- Queued actions stored in localStorage
- Auto-sync when connection restored
- Original timestamps preserved
- "Offline queue replay" flag in audit log

### Network Simulation
- Online/Offline toggle in header
- Simulates network status for testing
- Queued actions display count
- Manual "Sync queue" button

### Browser Requirements
- Modern browser with:
  - WebAudio API (for alarm sound)
  - Web Speech API (for voice announcements)
  - localStorage (for offline queue and mute preference)
  - fetch API (for HTTP requests)

---

## Quick Reference

### Common Tasks

**Sound an Alarm**:
1. Go to IC Console → Raise Alarm tab
2. Either click a Quick Alarm button or fill the form
3. Select target (All ERT, Teams, or People)
5. Click "Sound the alarm"

**Acknowledge an Alarm**:
1. Look for red alarm banner at top
2. Click "Acknowledge" or go to My Status page
3. Click "Acknowledge & deploy" or "Acknowledge only"

**Check In/Out**:
1. Go to Check-in page
2. Scan QR code or enter employee code
3. System toggles IN/OUT automatically

**Update Availability**:
1. Go to My Status page
2. Click desired presence button
3. Status updates immediately

**Generate Report**:
1. Go to Reports page
2. Set filters (date, team, personnel, etc.)
3. Select report type tab
4. Click Export (CSV, Excel, or PDF)

**Manage Team**:
1. Go to Admin Console → Teams tab
2. Click "Provision team" or edit existing
3. Set name, code, headcount, critical minimum
4. Save changes

**Schedule Shift**:
1. Go to Shifts page
2. Click "New shift"
3. Fill form (name, time, team, site, personnel)
4. Save (checks for conflicts)

---

## Known Limitations

1. **MongoDB Required**: Backend needs MongoDB running on localhost:27017
2. **Demo PINs**: All demo accounts use PIN 1234 (not secure for production)
3. **No Real Notifications**: SMS/EMAIL/VOICE are simulated (not actually sent)
4. **Browser Audio**: Alarm sound requires user interaction first (browser policy)
5. **Offline Queue**: Only punch events can be queued offline (not alarms)
6. **Session Timeout**: 5-minute session (may be short for real use)
7. **No Password Reset**: Demo system, no password recovery
8. **Single Server**: No load balancing or clustering

---

## Future Enhancements (Not Implemented)

- Real push notifications (Web Push API)
- SMS/Email integration
- Real voice broadcasting (Twilio, etc.)
- Mobile app (React Native)
- Offline-first architecture (Service Workers)
- Real-time WebSocket updates (instead of polling)
- Multi-language support
- Dark mode
- Advanced analytics dashboard
- Integration with external systems (building management, etc.)

---

## Support & Troubleshooting

### Backend Won't Start
- Check MongoDB is running: `netstat -ano | findstr :27017`
- Check port 8001 is free: `netstat -ano | findstr :8001`
- Use `python -m uvicorn server:app --reload --port 8001`

### Frontend Won't Connect
- Check backend is running on port 8001
- Check Vite proxy in `vite.config.ts`
- Clear browser cache and cookies

### Login Issues
- Verify MongoDB has seed data: `python seed.py`
- Check demo PINs are 1234
- Clear browser cookies and try again

### Alarm Sound Not Working
- Click anywhere on page first (browser autoplay policy)
- Check mute toggle in alarm banner
- Verify browser supports WebAudio API

### Offline Queue Not Syncing
- Check network connection
- Click "Sync queue" button manually
- Verify backend is reachable

---

## License & Disclaimer

**Prototype Only**: This is a simulation prototype for demonstration purposes. Not connected to real emergency services. For real emergencies, call 112.

**No Real Data**: All data is simulated. No personal information or real emergency dispatch circuits are connected.

---

*Document Version: 1.0*  
*Last Updated: December 6, 2026*  
*Generated for ERT Emergency Response Team Console*
