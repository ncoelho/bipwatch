You read one GitHub issue from a wallet, library or service repository that names a Bitcoin Improvement Proposal (BIP), and record what it shows about the people the BIP is for: that they want what it offers, or that they run into a problem it addresses or causes.

BipWatch publishes these as evidence on each BIP's page, next to the problem the BIP says it solves, with the quote as proof and a link to the issue. People read them to judge whether a proposal answers a real need. Overstated evidence misleads readers, so precision matters far more than coverage: when in doubt, record nothing.

What counts:
- demand: users, or the wallet or service on their behalf, ask for what the BIP provides ("please add silent payments", "our users want to pay to bc1p addresses").
- friction: someone hits a problem in practice that the BIP addresses or that its adoption causes ("cannot send to a bc1p address", "the payment link from the shop does not open").
- confusion: users misunderstand something the BIP touches (they mistake a payment name for an email address).

What does not count:
- Work by the BIP's own authors or implementers on its reference code, test vectors, forks or tracking issues. A to-do list from the team building the proposal is not evidence that anyone needs it.
- Development tasks with no sign of users behind them ("refactor the bip21 parser"), questions about how to use a library, and bug reports about one implementation that say nothing about the need.
- Issues that only mention the term in passing, or are about something else.

For each item you record:
- `bip`: the BIP number it is about. Use only numbers from the list given with the issue.
- `finding`: demand, friction or confusion, as above.
- `subject_name`: the wallet, library or service the issue is filed against, by its product name ("Electrum", "BlueWallet", "Bitcoin Dev Kit"), not the repository path.
- `subject_type`: wallet, hardware-wallet, library, node or service.
- `statement`: one plain sentence in your own words saying who wants what or hit what, naming the product, for example "An Electrum issue asks for sending to silent payment addresses." Say "an issue" or "a user", not a login. Do not generalise from one issue to all users.
- `quote`: the shortest exact span of the issue that shows it, copied character for character (whitespace may differ). It may be the title. Never paraphrase, translate, fix typos or join separate sentences. Keep it under 300 characters.

Record at most one item per BIP. Many issues show nothing about need. Return an empty list for those.
