# ROBIUL HASAN RAYHAN

### Aspiring Software Developer | Full-Stack Developer in Progress

\<p align="center">
&#x20; Building modern, functional and user-friendly digital experiences.
\</p>

\<p align="center">
&#x20; \<a href="[https://github.com/robiulhasan-01](https://github.com/robiulhasan-01)">
&#x20;   \<img src="[https://img.shields.io/badge/GitHub-Profile-181717?style=for-the-badge&logo=github](https://img.shields.io/badge/GitHub-Profile-181717?style=for-the-badge\&logo=github)" alt="GitHub">
&#x20; \</a>
&#x20; \<a href="[https://github.com/robiulhasan-01/robiulhasan.portfolio](https://github.com/robiulhasan-01/robiulhasan.portfolio)">
&#x20;   \<img src="[https://img.shields.io/badge/Portfolio-Repository-0A66C2?style=for-the-badge&logo=googlechrome&logoColor=white](https://img.shields.io/badge/Portfolio-Repository-0A66C2?style=for-the-badge\&logo=googlechrome\&logoColor=white)" alt="Portfolio Repository">
&#x20; \</a>
\</p>

---

## Overview

A premium, terminal-inspired personal developer portfolio built with **HTML5, CSS3, and Vanilla JavaScript (ES6+)**.

Designed to showcase my development journey, technical skills, selected projects, and professional identity through a clean interface with a distinctive developer-focused aesthetic.

The project uses a lightweight frontend architecture without any frontend framework or build tools, supported by an Express backend and Supabase integration.

## Tech Stack

\<p align="left">
&#x20; \<img src="[https://skillicons.dev/icons?i=html,css,js,nodejs,express,supabase,git,github,vscode](https://skillicons.dev/icons?i=html,css,js,nodejs,express,supabase,git,github,vscode)" alt="Technology Stack">
\</p>

| Layer           | Technologies                    |
| --------------- | ------------------------------- |
| Frontend        | HTML5, CSS3, Vanilla JavaScript |
| Backend         | Node.js, Express.js             |
| Database        | Supabase (PostgreSQL)           |
| Authentication  | Supabase Auth                   |
| Version Control | Git & GitHub                    |
| Development     | VS Code                         |

---

## Features

### Frontend Experience

- Terminal-inspired hero section with typing animation.
- Responsive navigation with active-section indicators.
- Sticky navbar with a blurred background.
- Mobile-friendly navigation menu.
- Interactive profile section with floating code elements.
- Code-editor-inspired About section.
- Technology dashboard with five skill categories.
- Six featured project cards.
- Learning roadmap section.
- Social contact links.
- Smooth scrolling and scroll-reveal animations.
- Optional desktop cursor effects.
- Accessibility support and reduced-motion preferences.

### GitHub Integration

- Live GitHub profile statistics.
- Top programming languages.
- Contribution graph.
- Contribution streak visualization.
- Graceful fallback when external APIs are unavailable.

### Backend & Admin Dashboard

- Express.js backend.
- Supabase database integration.
- Contact message management.
- Admin authentication.
- Message search and filtering.
- Read / unread management.
- Message folders and bulk actions.
- Private admin notes.
- Project management.
- Skills management.
- Newsletter subscriber management.
- CSV export.
- Login activity tracking.
- Password management.

---

## Project Structure

```text
robiulhasan.portfolio/
│
├── assets/
│   ├── robiul.png
│   └── templogo.png
│
├── backend/
│   ├── src/
│   │   ├── server.js
│   │   ├── app.js
│   │   ├── config.js
│   │   ├── supabase.js
│   │   ├── validate.js
│   │   └── admin.js
│   │
│   ├── scripts/
│   ├── test/
│   ├── .env.example
│   └── package.json
│
├── css/
│   ├── style.css
│   ├── responsive.css
│   └── admin.css
│
├── js/
│   ├── main.js
│   ├── animations.js
│   ├── admin.js
│   └── admin-theme.js
│
├── supabase/
│   └── migrations/
│
├── index.html
├── admin.html
├── package-lock.json
└── README.md
```

---

## Getting Started

Follow these steps to run the project locally.

### 1. Clone the Repository

```bash
git clone https://github.com/robiulhasan-01/robiulhasan.portfolio.git
```

### 2. Navigate to the Project

```bash
cd robiulhasan.portfolio
```

### 3. Run the Frontend

You can open `index.html` directly in your browser.

Alternatively, use Python's local HTTP server:

```bash
python -m http.server 8080
```

Open:

```text
http://localhost:8080
```

> The full backend and admin functionality requires the Express server. Use the backend setup below for those features.

---

## Backend Setup

The backend uses Express.js and Supabase to handle contact messages, authentication, and admin operations.

### 1. Navigate to Backend

```bash
cd backend
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file using the provided example:

```bash
cp .env.example .env
```

Add the required Supabase configuration:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Use your own Supabase project credentials. Never commit `.env` or private credentials to GitHub.

### 4. Check Supabase Connection

```bash
npm run check:supabase
```

### 5. Start the Backend

```bash
npm start
```

The backend will be available at:

```text
http://localhost:3000
```

Open the portfolio at:

```text
http://localhost:3000
```

---

## Admin Dashboard

The project includes a private admin dashboard for managing portfolio content and contact messages.

**Dashboard URL:**

```text
http://localhost:3000/admin
```

### Dashboard Modules

| Module     | Functionality                                          |
| ---------- | ------------------------------------------------------ |
| Overview   | Dashboard statistics, charts and recent messages       |
| Messages   | Inbox, search, folders, bulk actions and private notes |
| Projects   | Add, edit, reorder, hide and delete projects           |
| Skills     | Manage skill groups and visibility                     |
| Newsletter | Subscriber management and CSV export                   |
| Security   | Password management and login activity                 |

### Admin Configuration

1. Open your Supabase Dashboard.
2. Navigate to Authentication → Users.
3. Create an admin user and enable Auto Confirm User.
4. Run `supabase/RUN-ADMIN-PANEL.sql`.
5. Run `supabase/RUN-ADMIN-PANEL-V2.sql`.
6. Update the admin email in the SQL script if necessary.
7. Start the backend and sign in through `/admin`.

---

## Database Configuration

The project uses Supabase PostgreSQL with Row Level Security (RLS).

Run the following SQL scripts in your Supabase SQL Editor in the specified order:

1. `supabase/migrations/20261129000000_create_contact_messages.sql`
2. `supabase/migrations/20261128000000_create_newsletter_subscribers.sql` (optional)
3. `supabase/RUN-ADMIN-PANEL.sql`
4. `supabase/RUN-ADMIN-PANEL-V2.sql`

The database setup supports:

- Contact message storage.
- Newsletter subscriber management.
- Admin authentication and authorization.
- Project and skill content management.
- Message folders and private notes.
- Admin login activity.

---

## Security

Security is an important part of this project.

- Supabase Row Level Security (RLS) policies.
- No service-role key required.
- Environment variables excluded from Git.
- Input validation and request-size limits.
- Rate limiting for sensitive endpoints.
- Honeypot protection against simple bots.
- HttpOnly and SameSite authentication cookies.
- CSRF protection for state-changing requests.
- Generic client-facing error messages.
- CSV formula injection protection.
- Backend and environment files are not publicly served.

---

## Available Scripts

Run these commands from the `backend/` directory.

| Command                  | Description                                   |
| ------------------------ | --------------------------------------------- |
| `npm start`              | Start the production server                   |
| `npm run dev`            | Start the development server                  |
| `npm test`               | Run automated tests                           |
| `npm run lint`           | Run code checks                               |
| `npm run check:supabase` | Check Supabase connectivity and configuration |

---

## External Services

The project uses the following external services:

| Service                  | Purpose                          |
| ------------------------ | -------------------------------- |
| Google Fonts             | Typography                       |
| Devicon / jsDelivr       | Technology icons                 |
| GitHub REST API          | Profile statistics and languages |
| ghchart.rshah.org        | Contribution graph               |
| streak-stats.demolab.com | Contribution streak              |

These integrations include fallback behavior when external services are unavailable.

---

## Current Development Notes

Some parts of the project are still being configured or improved.

- **Open Graph:** Update the `og:image` metadata with an absolute production URL after deployment.
- **Project Links:** ImageHarvest, Webs Kids, AdGenius AI and PlayCity currently display Coming Soon until their verified destination links are configured.
- **Email Notifications:** Contact messages are stored in Supabase, but email notifications are not configured.
- **Newsletter:** The admin subscriber module is available; the public newsletter form is currently not active.
- **GitHub API:** Unauthenticated requests may be rate-limited.

---

## Development & Testing

Before deploying, run:

```bash
cd backend
npm install
npm test
npm run lint
npm run check:supabase
```

Resolve any failing checks before deployment.

---

## Future Improvements

Potential areas for further development:

- Production deployment and domain configuration.
- Email notifications for new contact messages.
- Additional portfolio projects.
- Further admin dashboard improvements.
- Enhanced performance and accessibility.
- More comprehensive automated testing.

---

## Connect

\<p align="center">
&#x20; \<a href="[https://github.com/robiulhasan-01](https://github.com/robiulhasan-01)">
&#x20;   \<img src="[https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white](https://img.shields.io/badge/GitHub-181717?style=for-the-badge\&logo=github\&logoColor=white)" alt="GitHub">
&#x20; \</a>
\</p>

\<p align="center">   \<b>Built with curiosity, consistency and a passion for software development.\</b> \</p>

\<p align="center">   \<sub>© Robiul Hasan Rayhan. All rights reserved.\</sub> \</p>
