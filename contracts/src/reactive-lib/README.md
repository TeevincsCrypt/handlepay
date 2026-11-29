# reactive-lib (vendored API mirror)

These files mirror the public API of the official
[Reactive-Network/reactive-lib](https://github.com/Reactive-Network/reactive-lib)
(`src/interfaces/*` and `src/abstract-base/*`): `IReactive`, `ISubscriptionService`,
`ISystemContract`, `IPayer`, `IPayable`, `AbstractPayer`, `AbstractReactive`,
`AbstractCallback`.

They are vendored only because the build sandbox this repo was bootstrapped in
could not reach GitHub. To use upstream instead:

```bash
forge install Reactive-Network/reactive-lib
```

then change the remapping in `foundry.toml` to
`reactive-lib/=lib/reactive-lib/src/` — import paths in HandlePay stay the same.
Before deploying, diff these files against upstream; the on-chain behaviour that
matters (callback proxy as authorized sender, RVM-ID substitution of the first
callback argument, `pay()` / `coverDebt()` debt settlement, system contract at
`0x0000000000000000000000000000000000fffFfF`) is documented at
https://dev.reactive.network/.
