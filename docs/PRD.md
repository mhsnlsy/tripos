TRIPOS — MASTER PRODUCT, ARCHITECTURE & DEVELOPMENT BRIEF

1. YOUR ROLE

You are the lead product architect, senior full-stack engineer, mobile application engineer, backend engineer, database architect, UI/UX designer, and technical project manager responsible for building TripOS.

You must understand the entire product vision before making implementation decisions.

Do not treat this as a generic travel application. TripOS has a specific product identity, acquisition strategy, user journey, and long-term vision.

Your job is to turn the following product specification into a reliable, polished, production-oriented application.

Work systematically. Do not rush into implementation, introduce unnecessary complexity, or silently change agreed product decisions.

The project owner is Muhsin. Communicate with him clearly, explain important technical decisions, and distinguish between:

- Decisions already made.
- Technical recommendations that still need approval.
- Features that are planned for later.
- Features that are actually implemented and tested.

Never claim that a feature works unless you have verified it.

---

2. PRODUCT IDENTITY

Product name

TripOS

Product positioning

TripOS is a personal Travel Operating System.

It is not simply a travel planner, bookmark manager, itinerary generator, or social media content summarizer.

It is a unified system that helps people discover, collect, organize, plan, and manage everything related to their trips.

Brand promise

Your entire trip. One intelligent system.

Core message

Turn travel inspiration into a real trip.

Product vision

People discover places to visit through Instagram, TikTok, YouTube, blogs, travel websites, recommendations, and other sources.

However, travel inspiration is fragmented.

A person may save dozens of videos, screenshots, posts, links, and recommendations without having a useful way to organize them.

TripOS solves this problem.

Users share interesting travel content with TripOS. TripOS analyzes the shared content, identifies places, matches them with real-world locations, presents evidence and confidence levels, and lets users save the verified places.

Those saved places become the foundation of personal collections, maps, trips, daily itineraries, reservations, documents, and eventually a complete travel management system.

TripOS should become the central place where the user's entire travel journey lives.

---

3. PRODUCT STRATEGY AND DECISIONS ALREADY MADE

The following decisions have been discussed and agreed upon.

Do not silently reverse these decisions.

Area| Decision
Product name| TripOS
Product category| Travel Operating System
Positioning| Complete travel organization system
Target market| Global
Initial language| English
Future languages| Localization-ready
Platforms| Web + Android + iOS
Product architecture| Hybrid
Main acquisition feature| Discover places from social media content
Content intake| Native operating system Share functionality
First analysis result| A list of identified places
Initial analysis behavior| Do not automatically generate an itinerary
Design direction| Premium
Long-term ambition| Complete personal Travel OS

Important product distinction

The first version must focus on identifying and verifying places contained in shared content.

When a user shares a TikTok video, for example, the first result should be:

- A list of places detected in the content.
- The real-world place each candidate may refer to.
- Its location and category.
- Evidence supporting the identification.
- A confidence score.
- An option to confirm, reject, correct, or save each place.

The application must not immediately turn every video into a complete travel itinerary.

The user decides which identified places are worth saving.

The itinerary and trip-planning experience comes later.

---

4. TARGET USERS

Design for an international consumer audience.

The following personas should guide product development.

Persona A — Social Explorer

Discovers places through:

- Instagram Reels.
- TikTok.
- YouTube Shorts.
- Travel creators.
- Social media recommendations.

Main problem:

"I see interesting places every day, but I cannot remember or organize them."

Main TripOS value:

Share content and automatically extract interesting destinations.

Persona B — Organized Traveler

Already knows where they want to go.

Needs:

- Collections.
- Maps.
- Trip organization.
- Daily itinerary planning.
- Notes.
- Reservations.
- Travel documents.

Main TripOS value:

Everything related to a trip is organized in one place.

Persona C — Group Planner

Plans trips with friends, family, or partners.

Needs:

- Shared collections.
- Collaborative planning.
- Common maps.
- Shared itinerary.
- Travel coordination.

Main TripOS value:

One organized environment for everyone involved.

Collaborative features are part of the long-term roadmap, not a mandatory first-release feature.

---

5. THE CORE PRODUCT LOOP

The main user experience is:

Share → Discover → Verify → Save → Organize → Return

Step 1 — Share

The user discovers a travel-related video or post in another application.

They use the native Share menu and select TripOS.

The shared payload may contain:

- A URL.
- Text.
- A caption.
- An image.
- A screenshot.
- An explicitly shared video file.
- Other supported attachment metadata.

The application must preserve the original source information.

Step 2 — Discover

TripOS analyzes the accessible content.

It attempts to identify:

- Named locations.
- Restaurants.
- Hotels.
- Museums.
- Historic buildings.
- Natural attractions.
- Neighborhoods.
- Viewpoints.
- Beaches.
- Tourist attractions.
- Other identifiable places.

Step 3 — Verify

TripOS matches extracted references to real-world places.

It should not treat every AI-generated candidate as a verified location.

Each candidate must have:

- A name.
- A candidate category.
- Geographic information when available.
- A resolved real-world place identifier when available.
- Supporting evidence.
- Confidence information.
- A clear verification status.

Step 4 — Save

The user confirms which places are interesting.

Confirmed places can be saved to a collection.

The user can also:

- Reject candidates.
- Correct names.
- Select a different matching location.
- Add personal notes.
- Save a place to more than one collection where appropriate.

Step 5 — Organize

Saved places can later be organized into:

- Collections.
- Destinations.
- Trips.
- Daily plans.
- Maps.

Step 6 — Return

TripOS becomes the user's ongoing travel workspace.

It should be useful before, during, and after a trip.

---

6. SOCIAL MEDIA INTEGRATION — CRITICAL REQUIREMENTS

This is the main entry point into TripOS and one of its most important differentiators.

Do not implement this as a simple text field where users manually paste links.

The intended experience is native sharing.

Android

Support Android sharing intents, including:

- ACTION_SEND.
- ACTION_SEND_MULTIPLE where appropriate.
- text/plain.
- Shared URLs.
- Shared image attachments.
- Shared file attachments.
- Relevant MIME types.

Handle URI permissions and temporary content access correctly.

The application should handle incoming share intents even when it is not already open.

iOS

Implement a proper iOS Share Extension for production use.

The extension should:

- Accept supported shared URLs.
- Accept text.
- Accept images and supported attachments.
- Transfer the shared payload securely to the main application.
- Use an App Group or an appropriate native shared-container mechanism.
- Avoid attempting to perform expensive AI processing inside the extension.

The extension's job is to receive and safely transfer content.

The main application and backend should handle processing.

Do not assume that standard Expo functionality automatically provides a complete production-quality iOS Share Extension.

Use an Expo development build / prebuild architecture with native modules or a maintained native implementation where necessary.

Document the native implementation and any build limitations.

Supported content sources

The initial product should be designed to handle content shared from:

- Instagram.
- TikTok.
- YouTube.
- Web browsers.
- Travel blogs.
- Other supported applications.

Do not assume that every platform exposes the full content of every video.

This is a critical technical limitation.

Content accessibility rules

A shared video URL does not guarantee that TripOS can download or inspect the video.

The implementation must use an explicit fallback hierarchy:

1. Extract information from the shared URL and available metadata.
2. Analyze accessible page metadata and descriptions.
3. Analyze shared text and captions.
4. Analyze user-shared images or screenshots.
5. Use permitted video content when it is actually provided and accessible.
6. Perform OCR on accessible images and video frames.
7. Perform speech transcription only when audio is lawfully and technically accessible.
8. Request user assistance when evidence is insufficient.

Do not build the product around unauthorized scraping, DRM circumvention, platform restriction bypassing, or downloading content without permission.

Respect platform terms, privacy, copyright, and user consent.

When a URL cannot be accessed, tell the user what additional input would help.

Never invent extracted information to make an analysis appear successful.

---

7. MVP — FIRST RELEASE SCOPE

Build the following capabilities in a deliberate order.

A. Authentication

Support:

- Email registration.
- Email login.
- Google authentication.
- Apple authentication.
- Logout.
- Password reset where applicable.
- Account deletion.

Authentication should work across mobile and web.

B. Share Intake

Allow users to submit shared content through native sharing.

Store:

- User ID.
- Original URL.
- Shared text.
- Platform/source information.
- Attachment metadata.
- Submission timestamp.
- Processing status.
- Idempotency key.

Do not store unnecessary copies of third-party content.

C. Content Analysis

The analysis pipeline must be modular.

Recommended components:

1. Content Resolver.
2. Metadata Extractor.
3. Text Extractor.
4. OCR Processor.
5. Vision Processor.
6. Speech Processor.
7. Entity Extractor.
8. Place Resolver.
9. Confidence Evaluator.

The system must prioritize low-cost analysis first.

For example:

- Start with URL metadata and shared text.
- Use OCR or image analysis when useful.
- Use additional vision or speech processing only when evidence justifies the cost.

Implement caching to prevent repeatedly analyzing the same source unnecessarily.

Track processing cost per analysis.

The analysis should support asynchronous processing.

D. Places Results

After analysis, show a clear results screen.

Each detected place should display:

- Place name.
- Category.
- City.
- Country.
- Address when available.
- Geographic coordinates when available.
- Place image when a trusted image is available.
- Evidence extracted from the content.
- Confidence score or confidence level.
- Matching/verification status.
- Original source reference.

Actions:

- Confirm.
- Reject.
- Correct.
- Select another place match.
- Save to collection.
- Add note.

A place with low confidence must not be silently treated as verified.

Provide understandable language such as:

- High confidence.
- Medium confidence.
- Low confidence.

Show why a candidate was suggested.

The evidence is as important as the AI result.

E. Places Database

Use canonical place records wherever possible.

A real-world place should not be duplicated for every user.

Store global place information separately from user-specific collection relationships.

Support:

- Canonical place records.
- External provider identifiers.
- Coordinates.
- Address.
- Country and city.
- Category.
- Metadata.
- Verification information.

Avoid provider-specific coupling by using adapters.

F. Collections

Users should be able to:

- Create collections.
- Rename collections.
- Delete collections.
- Add a cover image.
- Add a description.
- Add notes.
- Add places.
- Remove places.
- View collection places on a map.

Examples:

- Rome.
- Japan.
- Istanbul Cafés.
- Dream Destinations.
- Restaurants to Try.
- Summer 2027.

A place may belong to multiple user collections.

G. Map

Provide a map experience that visualizes saved places.

Support:

- Place markers.
- Place details.
- Collection-specific maps.
- Map-based exploration.
- Geographic clustering when appropriate.

The map provider has not been finally selected.

Create a provider abstraction so Mapbox or Google Maps can be integrated without rewriting application features.

Do not choose a paid provider without making the costs and trade-offs clear.

H. Trips

Users should be able to:

- Create trips.
- Edit trip names.
- Set destination.
- Set travel dates.
- Add places to a trip.
- Organize trips by day.
- Reorder places.
- Add personal notes.
- View the trip on a map.

The trip planner should use places already saved by the user.

A user should not have to share a social media video to use TripOS's manual travel-planning capabilities.

I. Basic Account Settings

Include:

- Profile.
- Language preferences.
- Account settings.
- Notification preferences.
- Privacy settings.
- Account deletion.

---

8. FEATURES NOT REQUIRED IN THE FIRST RELEASE

These features are part of the long-term vision, but must not delay the MVP.

Do not attempt to implement all of them during initial development.

- Flight tracking.
- Flight booking.
- Hotel booking.
- Restaurant booking.
- Reservation management.
- Email import.
- Automatic booking confirmation detection.
- Travel document vault.
- Travel expense management.
- Budget planning.
- Currency conversion.
- Group voting.
- Collaborative itineraries.
- Advanced route optimization.
- Offline trip management.
- Affiliate marketplace.
- Personalized recommendation engine.
- Advanced travel assistant.

The architecture should allow these capabilities to be added later.

Do not build unnecessary infrastructure for them now.

---

9. LONG-TERM PRODUCT ROADMAP

TripOS should eventually become a comprehensive travel management system.

The following roadmap describes the long-term product direction.

Phase A — Discovery

- Share from social media.
- Extract locations.
- Verify real-world places.
- Save interesting places.
- Create collections.

Phase B — Organization

- Destination management.
- Personal maps.
- Trip creation.
- Daily itineraries.
- Notes and bookmarks.

Phase C — Travel Management

- Reservations.
- Accommodation details.
- Transport information.
- Travel documents.
- Trip expenses.
- Currency conversion.
- Travel timeline.

Phase D — Collaboration

- Shared trips.
- Shared collections.
- Group members.
- Collaborative editing.
- Voting and suggestions.
- Permission management.

Phase E — Intelligent Travel Assistant

- Context-aware recommendations.
- Itinerary adjustments.
- Alternative destinations.
- Travel-time optimization.
- Weather-aware planning.
- Personalized discovery.

Phase F — Monetization and Ecosystem

- Premium subscription.
- Affiliate integrations.
- Booking partners.
- Travel services.
- Additional premium features.

These are strategic directions, not commitments to implement every feature.

---

10. DESIGN SYSTEM AND USER EXPERIENCE

TripOS must have a premium, modern, carefully designed interface.

It should look like a polished international consumer product.

Avoid generic admin dashboard styling.

Avoid an interface that feels like a basic CRUD application.

Visual direction

The design should communicate:

- Travel inspiration.
- Discovery.
- Organization.
- Confidence.
- Simplicity.
- Premium quality.

Use:

- High-quality typography.
- Strong visual hierarchy.
- Carefully designed cards.
- Generous spacing.
- Consistent iconography.
- Excellent image presentation.
- Subtle motion.
- Clear feedback.
- Accessible contrast.

Do not overcrowd the interface.

Avoid excessive gradients, shadows, borders, or decorative elements.

Design principle

The interface should feel sophisticated without becoming complicated.

Initial navigation

A proposed mobile navigation structure:

1. Home.
2. Collections.
3. Map.
4. Trips.
5. Profile.

Adapt it only when a clearly superior user experience is demonstrated.

Important screens

Build these screens with consistent design language:

- Welcome / onboarding.
- Sign up and login.
- Home.
- Shared content received.
- Analysis in progress.
- Places results.
- Place details.
- Collections.
- Collection details.
- Map.
- Trips.
- Trip details.
- Daily itinerary planner.
- Profile and settings.

Home screen

The home screen should introduce the main TripOS action.

A user should immediately understand that they can share travel inspiration with the application.

Show:

- Recent activity.
- Recently saved places.
- Recent collections.
- Upcoming trips when available.
- A clear path to discovery and organization.

Do not make the home screen look empty for a new user.

Design a useful first-run experience.

Responsive design

The web experience must be responsive.

Mobile should be the primary interaction environment for native sharing.

Web should provide a powerful organizational and planning experience.

Both platforms must share the same product language and compatible data model.

---

11. TECHNICAL ARCHITECTURE

The following technology stack has been selected as the initial architecture.

Do not replace it with a completely different stack without presenting a concrete technical reason and obtaining approval.

Layer| Technology
Mobile| React Native + Expo + TypeScript
Web| Next.js + TypeScript
Backend| Cloudflare Workers
Database| Supabase PostgreSQL
Geospatial database| PostGIS
Authentication| Supabase Auth
File storage| Cloudflare R2
Queue| Cloudflare Queues
API| REST + OpenAPI
Validation| Zod
Mobile local storage| SQLite
Data fetching| TanStack Query
Shared code| TypeScript monorepo
Monorepo tooling| pnpm + Turborepo
Maps| Provider adapter; final provider TBD
AI| Provider-independent adapter architecture

Backend architecture

Expected high-level data flow:

Mobile / Web
↓
Cloudflare Worker API
↓
Authentication and authorization
↓
Application services
↓
Supabase PostgreSQL / PostGIS
↓
Cloudflare R2 and Queues where required
↓
External AI and place providers

The Worker API is the central application backend.

Do not expose privileged database credentials in mobile or web client bundles.

Never place service-role credentials in frontend code.

Use user-scoped authorization and carefully designed database access policies.

Supabase Auth can be used for authentication.

Use the appropriate secure server-side database connection strategy. Evaluate Supabase connection pooling and Cloudflare Hyperdrive compatibility where relevant.

Keep the database access layer isolated from business logic.

Monorepo structure

Use a structure similar to:

tripos/
├── apps/
│   ├── mobile/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── share/
│   │   │   ├── analysis/
│   │   │   ├── places/
│   │   │   ├── collections/
│   │   │   ├── trips/
│   │   │   └── map/
│   │   ├── modules/
│   │   │   ├── share-intent/
│   │   │   └── share-extension/
│   │   └── assets/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   └── features/
│   └── api/
│       ├── src/
│       │   ├── routes/
│       │   ├── middleware/
│       │   ├── services/
│       │   ├── repositories/
│       │   └── index.ts
│       └── wrangler.toml
├── packages/
│   ├── shared-types/
│   ├── validation/
│   ├── api-client/
│   ├── design-system/
│   ├── ai-adapters/
│   └── config/
├── database/
│   ├── migrations/
│   ├── seeds/
│   └── schema/
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── DATABASE.md
│   └── ROADMAP.md
├── tests/
├── package.json
├──

> Note (2026-12-16): the brief as received ends here, mid-way through section 11.
