# MomoSwap

A minimal Uniswap V2-style automated market maker (AMM) built from scratch in Solidity for learning and experimentation.

## Features

* Factory for creating and managing trading pairs
* Constant-product AMM (`x * y = k`)
* ERC-20 liquidity provider (LP) tokens
* Add and remove liquidity
* Exact-input token swaps
* Exact-output token swaps
* 0.3% swap fee
* Protocol fee mechanism
* Slippage protection
* Deadline protection
* `skim()` and `sync()`
* TWAP price accumulation using UQ112x112 fixed-point encoding
* Foundry unit and fuzz testing

## Architecture

```text
MomoFactory
     |
     +---- MomoPair
     |       |
     |       +-- Token0
     |       +-- Token1
     |
     +---- MomoPair

MomoRouter
     |
     +---- MomoFactory
     +---- MomoPair
```

### Contracts

**MomoFactory**

* Creates trading pairs
* Keeps track of deployed pairs
* Manages protocol fee configuration

**MomoPair**

* Holds the two pool tokens
* Manages reserves and LP tokens
* Executes swaps
* Maintains the constant-product invariant
* Accumulates TWAP prices

**MomoRouter**

* Provides the user-facing liquidity and swap interface
* Handles token transfers
* Calculates swap amounts
* Provides slippage and deadline protection

## Tech Stack

* Solidity `0.8.24`
* Foundry
* OpenZeppelin Contracts
* ERC-20

## Status

Currently working on the core contracts and testing.

Once the contracts and tests are in a solid state, the next step is building the frontend and integrating the protocol with a user interface.
