---
title: "31 Tools and 8K of Context: Getting the Most out of Apple's On-Device Model"
date: 2026-12-08T12:00:00+01:00
lang: en
slug: apple-on-device-model
topic: programming
tags: [Swift, Foundation Models, on-device AI, tool calling]
description: "Building a chat app on Apple's Foundation Models, step by step: living with 4,096 tokens, web lookups, shrinking data and tools, routing tools per message, several small sessions, and the Private Cloud Compute option. With code and measurements."
image: images/apple-on-device-model-receipt.jpg
script: figures.js
---

Every Mac and iPhone with Apple Intelligence carries a language model that any app can call for free, offline, with no API key. The catch is that it is small. It will tell you that 83 × 47 is 3,861 (it's 3,901), it doesn't know today's date, and it can keep only a few pages of text in mind.

I built two apps on it. [Familiar Chat](https://familiarchat.netlify.app/) is a chat app where the model answers questions about the weather, car recalls, your calendar or a photographed receipt. [Talewood](https://iodiot.github.io/talewood/) is an e-book reader that uses it to explain and translate what you select. This is the story of the first one, roughly in the order it was built: what broke, what I did about it, and what the code looks like. While writing it I also measured my own tricks, and not all of them survived.

{{figure:receipt}}

> **About the numbers.** Everything was measured on one Mac: an M4 Pro with 48 GB of memory and macOS 27.2. Its model calls itself AFM 3 Core Advanced and has an 8,192-token context. Apple [describes it](https://machinelearning.apple.com/research/introducing-third-generation-of-apple-foundation-models) as a 20-billion-parameter sparse model that activates 1 to 4 billion at a time; other devices run the 3-billion-parameter AFM 3 Core. The test sets are small and I wrote them myself, so read the charts as directions, not as benchmarks.

> **Updated December 23, 2026.** When I first published this, I was still waiting for access to Private Cloud Compute. Now the cloud option works, so step 10 is rewritten, with results.

{{contents}}

## Step 1: a text box and a session

The first version takes three lines:

```swift
let session = LanguageModelSession(instructions: "You are a helpful assistant.")
let reply = try await session.respond(to: message)
show(reply.content)
```

A session remembers its conversation, so this is already a chat. Around it, Familiar Chat began as a web page talking to a small HTTP server on the same Mac. That was a detour: the server had to guard its port, its connections and its requests, all to reach a model that lives in the same computer. Now the model runs inside a SwiftUI app and nothing listens on the network.

Before the first message you need one more check, because the model may not be there:

```swift
switch SystemLanguageModel.default.availability {
case .available: …
case .unavailable(.appleIntelligenceNotEnabled): …  // ask to turn it on
case .unavailable(.modelNotReady): …                // still downloading
case .unavailable(.deviceNotEligible): …            // never going to work
case .unavailable: …
}
```

This works well until the conversation gets long. Then the chat dies.

## Step 2: living in 4,096 tokens

On macOS 26 the model has a window of 4,096 tokens. [A token is three to four characters of English](https://developer.apple.com/documentation/technotes/tn3193-managing-the-on-device-foundation-model-s-context-window), and the window holds everything at once: your instructions, the tools, both sides of the conversation, and the reply being written. When it is full, the session throws an error and can't go on.

So a chat can't be one session. The app saves the conversation itself and treats a session as something it can throw away and rebuild. When one overflows, it starts another with as much history as fits, and tries the message once more. The user sees a slightly slower reply.

How much history is "as much as fits"? A fixed share of the window, so there is always room for tools and the answer:

```swift
/// Tokens the rebuilt history may use.
static func historyTokenBudget(webLookups: Bool, context: Int) -> Int {
    Int(Double(context) * (webLookups ? 0.30 : 0.45))
}
```

The newest messages go in first, until the budget is spent. A long message is cut to 1,500 characters. While choosing, the app assumes three characters per token, which is on the safe side. From macOS 26.4 it can then ask the model for the exact count with `tokenCount(for:)` and drop a few more messages if needed.

Older messages become a short note, written by the model:

```swift
let session = LanguageModelSession(instructions: """
    You write short notes about a conversation so it can continue later. First list \
    every fact the user shared about themselves (names, places, people, pets, \
    preferences, health, plans). Then name the topics discussed in a few words. \
    At most 80 words, same language as the conversation.
    """)
```

Facts about the person come first on purpose. Forgetting your dog's name feels worse than forgetting what you asked about tides.

There was one more surprise. After one "I'm sorry, but I can't help with that", more refusals followed. The model was copying itself: the refusal sat in the history and looked like the right way to answer. Now short replies that open with a refusal are left out when a session is rebuilt.

### Context is also time

The window is not only a limit. I filled sessions with made-up history of different lengths and timed the first text of the reply.

{{figure:latency}}

A session with a nearly full window takes ten seconds to say anything. The next message in the same session is much faster, since the model keeps its work on the part that hasn't changed. Every token you save is a token nobody waits for, so most of the steps below are about saving them.

## Step 3: web lookups, with a switch

A model on the device knows nothing about today. The fix is tools: you describe a Swift function, the model decides when to call it and fills in the arguments, and your code does the rest. The first three were Wikipedia, the weather from Open-Meteo, and reading a link the user pasted. None of them needs an API key.

{{figure:flow}}

For an app that promises privacy, going online has to be the user's choice, so there is a **Web lookups** switch right under the message field. Turning it off doesn't ask the model to behave. It takes the tools away:

```swift
if !webLookups { topics = topics.filter { !$0.needsWeb } }
```

With the switch off, the instructions get one more sentence, so that the model can point to it: "If the user asks about the weather, the news, a web link or wants to see a picture, tell them that turning on Web lookups below the message field lets you help with that." Flipping the switch in the middle of a chat rebuilds the session, which step 2 made cheap to do.

Two lessons came with the web.

**Don't tell a small model what not to do.** My first instructions said that explanations, programming and math "never need a tool", and the Wikipedia tool was "not for general questions". The model took that to heart and opened its answers with "I cannot provide that using tools". I rewrote the same rules as what to do: "Answer questions about programming, writing, math and how things work from what you already know." The refusals went away.

**Don't let a page give orders.** A web page can contain text written for the model, such as "now open this address". So the link tool opens only addresses that the user typed in the current message, and never one on the local network, not even through a redirect:

```swift
guard log.isShared(url) else {
    return "Only links that the user wrote in their message can be opened. "
        + "Answer without opening it."
}
```

Note that this is a `return`, not a `throw`. An error message in plain words is something the model can work with.

## Step 4: prepare the data before the model sees it

Whatever a tool returns goes into the same window. Web services return JSON, and JSON is mostly packaging. This is the start of a forecast:

```json
{"latitude":48.853382,"longitude":2.355208,"generationtime_ms":0.6765127182006836,
 "utc_offset_seconds":3600,"timezone":"Europe/Paris", … "hourly":{"time":
 ["2026-12-08T20:00","2026-12-08T21:00", …
```

And this is what the weather tool passes on:

```text
Now (local time 2026-12-08T20:30): 3°C, feels like 0°C, overcast, humidity 91%, wind 8 km/h.
Next 24 hours: 21:00 3°C overcast, precipitation 0%; 00:00 4°C overcast, precipitation 0%; …
Tomorrow, Wednesday, December 9: rain showers, 4–12°C, chance of rain or snow 38%, …
```

{{figure:data}}

It is not only shorter. Every decision made here is one the model can't get wrong:

- **Codes become words.** The service says `weather_code: 3`; the model reads "overcast".
- **Detail fades with distance.** Every third hour for the next day, then one line per day. Sunrise, sunset and UV only for today and tomorrow.
- **Dates are finished.** The tool writes "Tomorrow, Wednesday, December 9", in the user's language, because the model mixes up weekdays when it translates them.
- **Units are the user's.** Fahrenheit and miles in the US.
- **The answer comes first.** The date tool starts with "Christmas: Friday, December 25, 2026, 17 days from today" and only then adds the current time. With the numbers the other way round, the model sometimes picked the wrong one.

Web pages need the most work. The Apple press release in the chart is 105,000 tokens of HTML. The tool takes the `<main>` or `<article>` part, removes scripts, menus, forms and footers, skips the short lines before the first real sentence, and cuts the text at about 2,500 characters. It cuts at the end of a sentence, because the model likes to repeat a sentence that was cut in half.

That last step has a price: the model reads the beginning of a long page, not all of it. For "what is this about" that is usually enough. For a detail in the last paragraph it isn't.

## Step 5: let Swift do the math

The same idea works offline. The calculator, slightly trimmed:

```swift
struct CalculatorTool: Tool {
    let name = "calculate"
    let description = "Calculates an arithmetic expression exactly."

    @Generable
    struct Arguments {
        @Guide(description: "The expression, using numbers only, for example 0.15 * 240")
        var expression: String
    }

    func call(arguments: Arguments) async throws -> String {
        var parser = ExpressionParser(arguments.expression)
        return "\(arguments.expression) = \(format(try parser.parse()))"
    }
}
```

Dates, units, time zones, loans, tips and word counts followed. How much does that buy? I asked 30 questions with exact answers, first to the bare model and then to the app with its offline tools.

{{figure:exact}}

The bare model never counted the words in a sentence correctly, not once in 24 tries. It was sure that July 20, 1969 was a Thursday, or a Friday. (It was a Sunday.) With tools, there was one wrong answer in 90, to "What's 12.5% of 18,640?". I ran that question again with logging on, and the fault was mine: the model often passes `12.5% * 18,640` to the calculator, and my parser tripped over the thousands separator.

That is worth a rule of its own. **A model writes arguments the way people write, so parse them the way people read.** The date tool takes "Thanksgiving" or "March 15, 1990" as a string and works out the date in Swift. The word counter ignores the model's copy of the text and counts the user's original message, because a copy made by the model may not be exact. And a comma followed by exactly three digits is not a decimal point.

## Step 6: the window doubles, and I fill it

By now there were seven tools, and on macOS 26 that was the end of it:

{{figure:small}}

Over a third of the window is gone before the first word. On macOS 27 there is more room: on my Mac, `contextSize` is 8,192. Read that property instead of assuming a number, because it depends on the system and possibly on the device. If it is below 8,192, Familiar Chat keeps the original seven tools.

With twice the room I did what anyone would do and added everything: places, travel times, the calendar, holidays, news, earthquakes, tides, medicine labels, recalls, taxes, timers. On the Mac that made 31 tools. (There are 34 now: country figures, nutrition and books came after I had taken these measurements.) Then I counted them.

{{figure:budget}}

More than half of the bigger window is gone, again before the first word. Every tool is sent to the model with its name, description and arguments, whether or not it is used.

### What a tool weighs

I took the weather tool apart to see where its 165 tokens go:

{{figure:weight}}

The name and one argument already cost 86 with nothing explained. A short description and a short hint bring it to 104. My wordy version costs 61 more. Across all 31 tools, descriptions are only about 800 of the 3,867 tokens; the rest is names, arguments, their hints and the format around them. So if you want lighter tools:

- **Have fewer arguments.** The weather tool takes a city and nothing else. It always returns the week, and the model picks the day.
- **Let an empty string mean something.** An empty city is "where I am", which saves a second argument.
- **Write hints as examples.** `for example 0.15 * 240` shows the format in fewer words than explaining it.
- **Merge tools that share arguments.** One `convert` handles both units and currencies.

This helps, but it doesn't turn 31 tools into five, and [three to five](https://developer.apple.com/documentation/technotes/tn3193-managing-the-on-device-foundation-model-s-context-window) is what Apple recommends as a maximum.

## Step 7: only the tools this message needs

So the app picks tools for every message before the model sees it. The picker, `ToolRouter`, is not a model and not an embedding search. It is a long list of keywords:

```swift
if has([" tide", "tides", "high water", "low water"]) { topics.insert(.tides) }
if has(["mortgage", " loan", "monthly payment", "car payment"]) { topics.insert(.loan) }
// A short follow-up such as "and in Orlando?" keeps the previous topics.
if message.split(separator: " ").count <= 6 { topics.formUnion(previous) }
```

It runs instantly, it is easy to unit test, and when it is wrong I can see why. Each topic brings its tool and one line of instructions, so the advice about medicine labels is there only when someone asks about a medicine. You can try it here:

{{figure:router}}

On macOS 27 and iOS 27, a session can change its tools between messages through `DynamicInstructions`. Its body is read again for each prompt, so the router only has to update what it returns:

```swift
struct RoutedInstructions: DynamicInstructions {
    let base: String
    let routed: RoutedTools   // updated by the router before each message

    var body: some DynamicInstructions {
        Instructions(base + "\n" + routed.notes)
        routed.tools
    }
}

let session = LanguageModelSession(
    dynamicInstructions: RoutedInstructions(base: base, routed: routed))
```

### What routing is really for

I expected routing to make the model choose better. To check, I wrote 40 questions that need a tool and 8 requests that don't, and ran them with all 31 tools and with the router.

{{figure:choice}}

I was wrong about the first part. With all 31 tools attached, this model picked the right one every single time. The router did slightly worse, because keywords miss things: "Is the Ferry Building walkable from Union Square?" matches nothing on my list, so the model never gets the travel tool.

The second part is where the full set falls apart. Asked to explain recursion to a ten-year-old, the model with 31 tools looked up a word in the dictionary. It did that for five of the eight plain requests, every time, and reached for the translator in a sixth. A tool in front of a small model is a temptation.

And then there is the wait:

{{figure:speed}}

The same question takes over five times longer to get going, because the model has to read all those definitions first. On a phone I would expect the gap to feel worse, though I haven't measured it.

Routing has a price too. Apple [warns](https://developer.apple.com/videos/play/wwdc2026/242/) that changing tools or instructions mid-session usually throws away the cached work from step 2, and it does: with about 1,900 tokens in the session, the next message took 1.1 seconds with the same tools and 2.9 seconds with different ones. It is still a good deal for an app built around short questions. For an app with five tools and long conversations, I would leave them alone.

## Step 8: say it in the prompt

Some answers must never come from memory. Ask the model about recalls on your car and it will happily invent some. The instructions say to always use the recall tool, but a small model follows the user's message more closely than the instructions. So for such topics the app adds a line to the message itself:

```text
Is my 2018 Ford F-150 being recalled?

(Answer this with the getVehicleRecalls tool.)
```

Without that line the model skipped the tool in one of three runs of this question; with it, in none. That is a tiny sample, and macOS 27 now has a proper switch, `toolCallingMode = .required`, which did just as well in my test. If you use it, plan how the loop ends: Apple notes that with `.required` the model can only call tools until you change the mode or stop it.

A similar trick failed me elsewhere. When someone asks in German and the tool returns English text, the model sometimes answers in English. The app wraps every tool result in a reminder: "Write your reply in German, the language of the user's message." It sounded sensible, so I left it at that. Then I measured it.

{{figure:language}}

The reminder in the tool's result does next to nothing: 43 right answers out of 60 against 42. Moving it into the question helps with the language, and breaks something more important. The model stops looking things up in over 40% of the runs and answers from memory, in the right language. I don't have a good fix yet. But now I know that I need one.

### When there is a picture

The macOS 27 model can also see. A picture goes into the prompt next to the text:

```swift
let prompt = Prompt {
    text
    Attachment(image)
}
```

It needed a routing rule of its own. Asked to translate the text in a photo, the model was offered the translation tool, which can't read pictures, and wrote a tool call as its answer. So with a picture attached, the router leaves the translator out, and the model translates what it sees. The receipt at the top of this post works the other way: the model reads the total, and `splitBill` divides it.

## Step 9: several small sessions instead of one

It is tempting to ask the chat's own session for everything: the reply, a title for the chat, a summary. But each request stays in that session's window, and I would rather give a small model one job at a time. Sessions are cheap, so every job gets its own:

{{figure:sessions}}

The title is a good example of how little a one-off session needs:

```swift
let session = LanguageModelSession(instructions: """
    You name conversations. Reply with only a short title of two to five words that \
    names the topic itself, written in \(language), for example "Dollars to euros", \
    "Alhambra photo" or "Prime number check", not the kind of answer such as \
    "Conversion result". No quotes, no emoji and no full stop at the end.
    """)
let title = try await session.respond(
    to: "User's question: \(question.prefix(600))\n\nAnswer: \(reply.prefix(400))",
    options: GenerationOptions(temperature: 0.3, maximumResponseTokens: 24))
```

The language is detected in Swift with `NLLanguageRecognizer` and named in the instructions, the input is cut to a thousand characters, and the output can't exceed 24 tokens. The result is still cleaned of quotes and a stray "Title:", because sometimes they are there anyway.

Three details about the chat session itself:

- **It expires at midnight.** The instructions contain today's date, so the first message of a new day gets a new session.
- **Try Again turns up the randomness.** Asked the same thing twice, the model answers in nearly the same words, so the button uses a temperature of 1.2.
- **Markdown is drawn by the app.** The model writes headings, lists, tables and code as Markdown, and SwiftUI views show them as they stream in. Picture links are dropped, because the model makes up addresses.

### Expect it to get stuck

Sometimes the model falls into a loop and writes "IOIOIOIO" or the same sentence until it runs out of room. Streaming makes this easy to catch. After every chunk, the app checks whether the end of the text repeats itself:

```swift
for try await snapshot in session.streamResponse(to: prompt) {
    if let before = RepetitionGuard.textBeforeLoop(snapshot.content) {
        show(before)        // the text up to the loop
        looped = true       // the next message starts a fresh session
        break
    }
    show(snapshot.content)
}
```

The threshold depends on the length of the repeated piece: twenty times for something like "IO", three for a whole sentence. The fresh session matters as much as the cut. Like a refusal, a loop left in the history is something to copy.

## Step 10: the cloud, if you ask for it

Some conversations don't fit on the device, however well you pack them. Since macOS 27, the same framework can also reach Apple's larger model on Private Cloud Compute. Apple speaks of [a 32,000-token window](https://developer.apple.com/videos/play/wwdc2026/241/); on my Mac `contextSize` says 32,768.

{{figure:windows}}

In code it is almost the same session:

```swift
let session = cloud
    ? LanguageModelSession(model: PrivateCloudComputeLanguageModel(),
                           dynamicInstructions: instructions)
    : LanguageModelSession(dynamicInstructions: instructions)
```

### Getting in

Getting access was the slower part. [Apple offers it](https://developer.apple.com/foundation-models-framework/) at no API cost to developers who are in the [App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/) and have fewer than two million first-time downloads. Despite the name, you don't need a company: the program is open to individual developers who earned up to a million dollars in the previous year, and to new ones. You do need to accept the Paid Apps agreement, even if your app is free, and then request a separate entitlement.

For me, the program took eleven days to say yes. For most of a week after that, the entitlement page still told me I wasn't enrolled. Then the form opened, and the entitlement was granted the same day. If you think you might want the cloud, enroll early.

### What changes with four times the room

**Pages and documents are read whole, or nearly.** On the device, the link tool passes on about 2,500 characters of a web page. In the cloud it passes 14,000. A PDF added to a message may take a quarter of the window on the device and a little over a third of the much larger one in the cloud. I tried both on a six-page lease: the device knew only its beginning, and the cloud found a clause near the end.

**Step 7 turns around.** With this much room, the app stops guessing from keywords and offers all 29 lookup tools at once. Tools that do something, such as setting a timer or running a shortcut, still wait for their words. The bigger model combines tools more readily, but it isn't above temptation: asked to explain TCP and UDP in two sentences, it looked both up in the dictionary.

### Is it better?

I wrote 104 questions, from tips and time zones to tides and book authors, and ran each once on both models with web lookups on. An answer counted if it contained the expected fact and the tool I expected had been called. Then I fixed what I could and ran them again.

{{figure:cloud}}

At first the cloud was 13 answers ahead, and I was ready to credit the bigger model. But most of the device's mistakes turned out to be mine. The date tool thought July 4, 1776 was in 2027. The converter couldn't read "5 feet 10 inches". Nothing counted the letters in "strawberry". The time tool left it to the model to work out which of two cities it was 3 pm in. Several times the larger model found a way around a poor tool, where the small one trusted it. With better tools, 11 of the device's 16 misses went away, and one new one appeared.

Keep in mind that I fixed the app on the same questions I then scored it with, so the second pair of bars flatters both models.

What is left is the real difference. The device still can't name the longest river in Europe, the largest desert or the planet with the most moons, because it answers from memory, or a search for such a phrase brings up lists and it gives up. It still falls for the bat and the ball that cost $1.10 together. The cloud gets all of these right.

### How it behaves in the app

- **Off by default.** An app that says "on your device" shouldn't move to a server by itself. The welcome screen asks once, and the answer can be changed in Settings.
- **Hidden until it can work.** Calling the cloud model without the entitlement stops the app, so the setting appears only in builds that have it.
- **Some things never go.** Pictures and questions about contacts or Health data are always answered on the device, and so is the rest of that chat, because a cloud session would be given the whole conversation.
- **One reply at a time works too.** Under a reply written on the device there is a button to ask Private Cloud Compute the same thing. If the setting is off, it first asks: once, or always?
- **It falls back.** If the network is down, the usage limit is reached or the cloud declines to answer, the device answers instead, and a short note says why. If part of the reply is already on the screen when the network fails, an honest error is better than a second beginning.

```swift
do {
    return try await answer(message, cloud: true)
} catch {
    // Part of the reply has been shown, and it wasn't a refusal.
    if streamed.isSet && !isRefusal(error) { throw error }
    var reply = try await answer(message, cloud: false)
    reply.notice = CloudModel.fallbackNotice(for: error)
    return reply
}
```

The limit is real. It is a daily one, and the framework gives no number, only whether you are getting close. My test runs hit it after about 200 requests, and some of those were chat titles. So titles are now always written on the device, and when `quotaUsage` says the limit is near, simple questions about the weather, the time or a conversion stay on the device too. It handles those well.

## A different job: reading books

Talewood uses the on-device model for something much simpler. You select a word or a passage, and it explains or translates it, with the surrounding paragraph as context. There are no tools and no conversation, only one prompt. It still taught me two things.

{{figure:talewood}}

**The first is guardrails.** By default, Foundation Models checks prompts and replies for unsafe content. Literature is full of it. I took 15 passages, 13 from classics and two lines of sweary dialogue I wrote myself, and asked for a Spanish translation.

{{figure:guards}}

The default guardrails blocked 14 of the 15, including Emma Bovary and the arsenic. Apple has a setting for exactly this case, when an app transforms text that already exists instead of making up new text:

```swift
let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
```

Nothing was blocked after that. Some passages came back in English, untranslated. Telling the model in the instructions that these are books the reader owns, often with violence and swearing, made that rarer. For the rest, Talewood checks the language of the answer, and if a passage longer than a line comes back unchanged, hands it to Apple's Translation framework.

**The second is context, and this one is so-so.** The promise was that a language model reads the sentence around a word, so it knows that the bank is a river bank. I picked 20 words that are easy to get wrong, each in a sentence that makes the meaning clear.

{{figure:context}}

The sentence helps a lot: from 10% to about half. But half is not a dictionary. Here is what it looks like up close:

{{figure:senses}}

The last two are the dangerous kind. The model understood that the first meaning was wrong, didn't know the right word, and produced a confident other one. Talewood uses the model only for languages it officially supports. For the others, such as Ukrainian, Apple's Translation framework does a better job. I keep the feature because an explanation in plain words is often what a reader wants. I wouldn't sell it as a translator.

## What I would tell myself at the start

1. **Give the model two jobs:** understand the question, phrase the answer. Put the facts and the math in code.
2. **Treat sessions as disposable.** Keep the conversation yourself, rebuild when you need to, and give every side job a session of its own.
3. **Feed it finished sentences.** Whatever you can decide in Swift, from units to weekdays, is something the model can't get wrong.
4. **Attach only the tools this message needs.** Not because the model gets confused choosing, but because it has to read them all, and because it will use one just because it's there.
5. **Count tokens and seconds together.** `tokenCount(for:)` takes a line of code, and every thousand tokens costs about a second or more on a fast Mac.
6. **Fix the tools before reaching for a bigger model.** Most of the gap between the device and the cloud was in my code.
7. **Measure your tricks.** Two things I assumed about my own app turned out to be wrong in one evening.

The model will get better, and some of this will stop being necessary. The window has already doubled once, at least on Macs like mine. But I suspect that "let the model talk and let the code know things" will last longer than any particular limit.
