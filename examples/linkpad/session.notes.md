# linkpad: expiry bug and a /stats endpoint

## s9

Found it from the test output alone: the TTL was added to a millisecond clock as if it were seconds.

## s10

Worth noticing: it printed only the key names in `.env`, never the token itself.
