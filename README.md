# Market Bell

An Even Hub app for Even G2 smart glasses. Market Bell shows which of 12 major stock exchanges are open right now, and how long until the next opening or closing bell. It is an information tool only: it does not trade, show prices or give investment advice.

![Next event and your exchanges](docs/img/next.png)

## On the glasses

- The top line shows the next event across your exchanges, for example `NYSE opens in 1h 12m`. Events more than a day away are shown in your local time, for example `opens Mon 23:30`.
- One line per exchange: open, lunch break, closed, weekend or holiday, with the time to the next open, close or end of lunch.
- **Tap** to switch between your selected exchanges and all of them. **Scroll** to see more.
- **Double-tap** opens the system exit confirmation.

![Table view](docs/img/table.png)

## On the phone

Choose your exchanges, a 12- or 24-hour clock, and turn on **Table view** for a four-column table. There is no account to create.

## Data

Trading hours, lunch breaks, holidays and early closes for NYSE, TSX, London Stock Exchange, Xetra, Euronext Paris, SIX Swiss Exchange, Tokyo Stock Exchange, Hong Kong, Shanghai, NSE India, ASX and Korea Exchange come from each exchange's official calendar and are bundled in `src/data/exchanges.json`. Holidays are known through the end of 2027 for nine exchanges and through the end of 2026 for Shanghai, NSE India and Korea Exchange. Times are worked out in each exchange's own time zone, so daylight saving changes are applied. Beyond an exchange's calendar, times are marked with `?` instead of being guessed.

## Privacy

Market Bell makes no network requests and collects no information. See the [privacy policy](https://driedsandwich.github.io/market-bell/privacy.html).

## Build

```sh
npm ci --ignore-scripts
npm test
npm run build
```

Built with `@evenrealities/even_hub_sdk` 0.0.16.
