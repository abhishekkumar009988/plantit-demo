# Plantit Garden

A browser simulation of two decisions in a plant shop. Which paired phone can take the next login request? Can a reviewer match a bank credit to the right order when two customers pay the same amount?

[Open the interactive demo](https://abhishekkumar009988.github.io/plantit-demo/)

## Try it in a minute

1. In **OTP routing**, choose **Run six requests**. Each simulated SIM starts with one message left. Five requests use five phones in order and the sixth is held. **Retry last** leaves the counts unchanged.
2. Choose **Reset day**, take Basil offline and run six requests again. Four route and two are held. Reconnect Basil and route one new request. Previously held requests stay in the history.
3. In **UPI review**, compare the two records for Basil, tick the review box and choose **Check match**. Select Fern, then **Other order’s transfer ID**. Confirm the review again. The second order stays unpaid because the transfer ID (UTR) was already used.
4. Select **Matching credit** to match Fern with its own transfer. **Checks** runs 17 cases on separate data without changing your session.

## How it works

[demo.js](demo.js) selects the first online phone with quota. It remembers the last request so a retry cannot spend another slot. The checkout compares the order reference, payee and amount in integer paise. A manual review is required before recording a unique transfer ID. The order reference and bank transfer ID serve different purposes.

The examples are fictional. No SMS, real login, payment instructions, customer records or bank connections are included. The browser keeps all state in memory until refresh. This is an illustrative model of the workflows. The original application, its server and Android client remain separate. The checks cover this model only.

## Run locally

Download the repository and open [index.html](index.html) alongside demo.js. No package installation or credentials are needed.

With Node.js 24, run the checks and optional in-memory SQLite report from the project folder.

```sh
node demo.js
node demo.js --report
```

The report counts attempts by scenario. A left join keeps phones with no assignments in the result. Grouping by outcome also counts requests with no assigned phone.

| Scenario | Requests | Routed | Held |
| --- | ---: | ---: | ---: |
| All phones online | 6 | 5 | 1 |
| Basil offline | 6 | 4 | 2 |
