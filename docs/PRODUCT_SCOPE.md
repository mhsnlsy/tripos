# TripOS MVP Product Scope

## Positioning

TripOS is a premium personal Travel OS. Its first product loop turns a social share into a user-approved list of real places.

## Locked decisions

- Brand: TripOS
- Input: native Share on mobile; paste/upload fallback on web
- Analysis output: place candidates, not an automatically generated itinerary
- Design: premium editorial travel aesthetic
- Initial locale: English
- Platforms: Android, iOS and web

## MVP journeys

### Share-to-places
1. User shares a supported URL/text/media item to TripOS.
2. TripOS accepts it and shows processing state.
3. Analysis extracts place candidates with evidence.
4. Place resolver matches candidates to provider-backed places.
5. User saves, rejects or requests correction.

### Collections
- Create, rename and delete collections.
- Add/remove verified places.
- Add personal notes and reorder places.
- View collection places on a map.

### Trips
- Create a trip with destination and dates.
- Create days and add saved places.
- Reorder places within a day.
- Add notes and optional visit-time estimates.

## Explicit non-goals for MVP

- Booking flights/hotels.
- Email inbox ingestion.
- Live flight tracking.
- Social network scraping or bypassing login walls.
- Group expense settlement.
- Offline map downloads.
- Automatically publishing an itinerary from one social media share.

## Core success metrics

- Share accepted to analysis started conversion.
- Completed/partial analysis rate.
- Candidate precision measured by human review.
- Candidate save rate.
- First collection creation.
- First trip creation from saved places.
- D7 and D30 retention.
- Cost per successfully saved place.
