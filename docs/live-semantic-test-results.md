# Live semantic search results

The live run used Gemini embeddings and the configured PostgreSQL catalog. All 40 catalog pairs were indexed. Each case checked that an expected product appeared in the top five and that returned orders belonged to the matched products.

| Case | Query | Top result | Matching orders | Result |
|---|---|---|---:|---|
| 1 | wireless audio | Wireless Mouse | 8,048 | Pass |
| 2 | portable solid state storage | Portable SSD 1TB | 8,072 | Pass |
| 3 | computer display monitor | 27" Monitor | 7,251 | Pass |
| 4 | wireless mouse for a laptop | Wireless Mouse | 8,080 | Pass |
| 5 | camera for video calls | Webcam 1080p | 8,049 | Pass |
| 6 | adapter hub for USB C ports | USB-C Hub | 8,005 | Pass |
| 7 | noise cancelling headphones | Noise-Cancelling Headphones | 7,038 | Pass |
| 8 | weights for a home gym | Dumbbell Set | 5,540 | Pass |
| 9 | mat for yoga exercises | Yoga Mat | 4,616 | Pass |
| 10 | shelter for two people camping | Camping Tent, 2-person | 5,270 | Pass |
| 11 | furniture for storing books | Bookshelf, 5-tier | 4,103 | Pass |
| 12 | organize a cluttered desk | Desk Organizer | 6,585 | Pass |
| 13 | small notes that stick to paper | Sticky Notes | 7,437 | Pass |
| 14 | paper for an office printer | A4 Paper, 500 sheets | 8,275 | Pass |
| 15 | electric device to boil water | Electric Kettle | 6,705 | Pass |
| 16 | device that cleans indoor air | Air Purifier | 6,006 | Pass |
| 17 | Hindi headphone or speaker query | Bluetooth Speaker | 6,422 | Pass |
| 18 | Spanish bookshelf query | Bookshelf, 5-tier | 4,103 | Pass |
| 19 | French sports water bottle query | Water Bottle 1L | 5,288 | Pass |
| 20 | computer storage and screens | 27" Monitor | 2,111 | Pass |

Case 20 also applied Electronics, delivered and a minimum amount of 200, sorted by amount descending.

## Interpretation

The 20 passing checks establish top-five recall for these examples and verify the returned order filters. They do not establish that every match is relevant. For example, the wireless audio query ranked Wireless Mouse first, with Bluetooth Speaker and Noise-Cancelling Headphones also in the top five. Returning five products can include unrelated items.

Run the checks again with `npm run test:semantic`. Results and counts may change as the catalog changes.
