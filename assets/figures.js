// Tooltips for the charts, and the "try the router" figure.
(() => {
  let tip;
  const hide = () => { tip?.remove(); tip = null; };
  const show = (el, x, y) => {
    hide();
    const [value, label] = el.dataset.tip.split('|');
    tip = document.createElement('div');
    tip.className = 'fig-tip';
    const b = document.createElement('b'); b.textContent = value;
    const s = document.createElement('span'); s.textContent = label || '';
    tip.append(b, s); document.body.append(tip);
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
    tip.style.top = (y - r.height - 14 < 8 ? y + 18 : y - r.height - 14) + 'px';
  };
  document.addEventListener('pointermove', e => {
    const el = e.target.closest?.('[data-tip]');
    if (el) show(el, e.clientX, e.clientY); else hide();
  });
  document.addEventListener('focusin', e => {
    if (!e.target.matches?.('[data-tip]')) return;
    const r = e.target.getBoundingClientRect();
    show(e.target, r.left + r.width / 2, r.top);
  });
  document.addEventListener('focusout', hide);
  addEventListener('scroll', hide, { passive: true });

  const root = document.querySelector('[data-router]');
  if (!root) return;
  const { tools, notes, base, overhead, context, all } = JSON.parse(root.querySelector('script[type="application/json"]').textContent);

  // The app's keyword rules, carried over from Swift as they are.
  function match(message) {
    const text = ' ' + message.toLowerCase().replaceAll('’', "'") + ' ';
    const has = words => words.some(w => text.includes(w));
    const topics = new Set();
    const hasDigits = /\d/.test(text)
    if (hasDigits && has(["+", "*", "×", "/", "^", "%", " x ", " times ", " plus ", " minus ", " divided", " squared", " cubed"])
        || has(["percent", " tip", "split", "calculat", "square root", "sqrt", "power of", "average", "interest",
                "tax", "discount", "how much is", "how much are", "what's", "what is"]) && hasDigits
        || has(["calculate", "compute", "arithmetic"])) {
        topics.add('math')
    }
    if (has(["mortgage", " loan", "monthly payment", "car payment", " apr ", " apr,", " apr.", "financing", "amortiz"])) {
        topics.add('loan')
    }
    const weakDate = has(["today", "tomorrow", "yesterday", "tonight", "this year", "next year", "next week"])
    if (has([" date", "day of the week", "what day", "days until", "days till", "days left", "how many days",
            "how many weeks", "weeks until", "how long until", "how long till", "how old", " age ", "born", "birthday",
            "anniversary", "countdown", " since ", " ago", "what time is it", "what year", "what's today", "what is today", "holiday", "christmas", "thanksgiving", "easter",
            "halloween", "new year", "valentine", "memorial day", "labor day", "independence day", "july 4",
            "4th of july", "fourth of july", "juneteenth", "mother's day", "father's day", "black friday",
            "сколько дней", "какое число", "какой день", "скільки днів", "яке число"])) {
        topics.add('date')
    }
    if (has(["time in ", "time is it in", "time zone", "timezone", " am in ", " pm in ", " o'clock in", "time difference",
            "который час в", "время в", "котра година в", "qué hora", "que hora", "hora es en", "wie spät", "uhrzeit in",
            "quelle heure", "che ore sono", "que horas são"])) {
        topics.add('time')
    }
    if (has(["convert", "exchange rate", "currency", " in dollars", " in euros", " to dollars", " to euros", " yen",
            " pounds", " kilo", " kg", " grams", " ounce", " oz", " cup", "tablespoon", "teaspoon", " gallon", " liter",
            " litre", " quart", " pint", " mile", " km", "kilomet", " meter", " metre", " feet", " foot", " inch",
            " yard", "celsius", "fahrenheit", "°", " mph", "km/h", " acre", "hectare", "calorie", " in usd", " in eur",
            " to usd", " to eur", " dollars", " euros"]) && (hasDigits || has(["how many", "how much", "convert", "rate"]))) {
        topics.add('convert')
    }
    if (has(["calendar", "schedule", "meeting", "appointment", "remind", "reminder", " event", "agenda",
            "what do i have", "am i free", "am i busy", "to-do", "todo", "напомни", "нагадай", "календар"])) {
        topics.add('calendar')
    }
    if (has(["translate", "how do you say", "how to say", "how do i say", "in spanish", "in french", "in german",
            "in italian", "in japanese", "in chinese", "in korean", "in portuguese", "in russian", "переведи", "переклади"])) {
        topics.add('translate')
    }
    const hasLink = has(["http://", "https://", "www."])
    if (hasLink) { topics.add('link') }
    if (has(["weather", "forecast", " rain", "snow", "temperature", " hot ", " cold", "warm", "jacket", "umbrella",
            "sunny", "cloudy", "humid", " wind", " uv ", "uv index", "sunset", "sunrise", "air quality", "storm",
            "freezing", " alert", "warning", "the air ", "air bad", " aqi", "smog", "wildfire smoke", "pollution", "pollen", " storm", "tornado", "hurricane", "blizzard", " flood", "heat wave",
            "погод", "дожд", "дощ", "снег", "сніг", "температур"])) {
        topics.add('weather')
    }
    if (has(["near me", "nearby", "nearest", "closest", "around here", "find a ", "find an ", "find me", "where can i",
            "where's a", "where is a", "where's the nearest", "restaurant", "cafe", "café", "coffee", "pizza", "taco",
            "sushi", "burger", " eat", "food", "pharmacy", "drugstore", "gas station", "hospital", "urgent care",
            " store", " shop", "grocer", "supermarket", "museum", "hotel", " bar ", " bars", " gym", " atm", " bank",
            "open now", "best ", "starbucks", "target", "walmart", "mcdonald"])) {
        topics.add('places')
    }
    if (has(["how long does it take", "how long to ", "how long is the drive", "how long would it take", "how far",
            "drive from", "drive to", "driving", "walk from", "walk to", "walking", "distance", "commute", "by car",
            "by train", "by bus", "public transit", "transit", "directions", "get from", "get to ", "route"])) {
        topics.add('travel')
    }
    if (has(["holiday", "day off", "days off", "federal", "bank holiday", "long weekend", "market closed", "closed on",
            "stock market", "праздник", "свято", "вихідн", "выходн"])) {
        topics.add('holidays')
    }
    if (has([" moon", "lunar"])) { topics.add('moon') }
    if (has(["heads or tails", "random number", "pick a number", "choose a number", "coin flip"])
        || has([" flip", " toss"]) && has([" coin"]) || has([" roll"]) && has([" die", " dice"])) {
        topics.add('chance')
    }
    if (has(["earthquake", "quake", "seismic", "tremor", "землетряс"])) { topics.add('earthquakes') }
    if (has([" tide", "tides", "high water", "low water", "прилив", "отлив"])) { topics.add('tides') }
    if (has(["define ", "definition", "meaning of", " mean?", " mean ", "synonym", "antonym", "pronounce", "how do you spell"])) {
        topics.add('dictionary')
    }
    const foodWords = ["food", "peanut", "butter", "cheese", "salad", "lettuce", "spinach", "egg", "meat", "beef", "chicken",
                     "turkey", "pork", "fish", "milk", "formula", "onion", "cookie", "snack", "cereal", "flour", "fruit",
                     "berries", "blueberr", "strawberr", "cucumber", "tomato", "sprouts", "juice", "candy", "chocolate",
                     "ice cream", "yogurt", "sausage", "deli", "tea", "spice", "pet food", "dog food", "cat food"]
    if (has([" recall", "recalled"]) && has(foodWords)) {
        topics.add('foodRecalls')
    }
    if (has([" recall"]) && !topics.has('foodRecalls') && (hasDigits || has(["recalls", " car", "truck", " suv", "vehicle", "van ", "honda", "toyota",
                                               "ford", "chevy", "chevrolet", "tesla", "nissan", "jeep", "hyundai", "kia",
                                               "subaru", "bmw", "mercedes", "volkswagen", " vw ", "dodge", "ram ", "gmc",
                                               "mazda", "lexus", "audi"]))) {
        topics.add('recalls')
    }
    if (has(["side effect", "medicine", "medication", " drug", " pill", "capsule", "dosage", " dose",
            "how much can i take", "how many can i take", "prescription", "over the counter", " otc",
            "ibuprofen", "acetaminophen", "tylenol", "advil", "motrin", "aleve", "naproxen", "aspirin", "benadryl",
            "claritin", "zyrtec", "allegra", "loratadine", "cetirizine", "nyquil", "dayquil", "mucinex", "sudafed",
            "pepto", "imodium", "melatonin", "antihistamine", "antibiotic", "amoxicillin", "лекарств", "таблетк", "ліки",
            "принимать", "приймати", "дозировк", "побочн"])) {
        topics.add('medicine')
    }
    if (has(["'s birthday", "birthdays", "whose birthday", "phone number", "'s number", "email address", "'s email",
            "'s address", "home address", "contact info", "contact card", "in my contacts", "день рождения у", "номер телефона",
            "адрес у", "день народження"])) {
        topics.add('contacts')
    }
    if (has(["shortcut", "быструю команду", "быстрая команда", "швидку команду"]) && !has(["keyboard shortcut"])) {
        topics.add('shortcuts')
    }
    if (has([" steps", "step count", "how far did i walk", "how much did i walk", "did i walk",
            "calories did i burn", "calories burned", "active calories", "how did i sleep", "how much did i sleep",
            "how long did i sleep", "sleep last night", "hours of sleep", "my sleep", "heart rate", "my pulse", "resting heart",
            "my weight", "how much do i weigh", "шагов", "кроків", "пульс", "как я спал", "сколько я спал", "як я спав"])) {
        topics.add('health')
    }
    if (has(["how many words", "word count", "how many characters", "character count", "how many letters", "count the words",
            "count the characters", "count words", "count characters", "reading time", "how long to read", "how long would it take to read",
            "characters long", "words long", "сколько слов", "сколько символов", "скільки слів", "скільки символів"])) {
        topics.add('counting')
    }
    if (has(["tax bracket", "income tax", "federal tax", "taxes on", "tax on my", "owe in tax", "take-home", "take home pay",
            "after tax", "after-tax", "payroll tax", "fica", "standard deduction", "sales tax", "tax rate"])) {
        topics.add('taxes')
    }
    if (has([" tip ", " tip?", " tip.", " tip,", "tipping", "gratuity", "split the bill", "split the check", "split it "])) {
        topics.add('tip')
    }
    if (has(["timer", "set an alarm", "stopwatch", "countdown for", "remind me in "])) { topics.add('timer') }
    if (has(["on this day", "this day in history", "today in history", "happened on", "happened today", "in history on"])) {
        topics.add('history')
    }
    if (has([" news", "headline", "what's happening", "what is happening", "current events", "going on in the world",
            "новост", "новин"])) {
        topics.add('news')
    }
    if (has(["bitcoin", "ethereum", "crypto", " btc", " eth ", "dogecoin", "solana", " xrp", "биткоин", "біткоїн"])) {
        topics.add('crypto')
    }
    if (has(["who ", "who's", "what is ", "what are ", "what was ", "what were ", "when was", "when did", "where is ",
            "tell me about", "picture", "photo", "image", "show me", "look like", "looks like", "history of",
            "population", "capital of", "tallest", "largest", "biggest", "founded", "invented", "discovered",
            "wikipedia", "кто ", "что такое", "расскажи про", "покажи", "хто ", "що таке", "розкажи про"])
        && !['weather', 'places', 'news', 'crypto', 'link', 'math', 'history', 'moon', 'earthquakes', 'tides', 'dictionary', 'chance', 'recalls', 'medicine', 'counting', 'taxes', 'foodRecalls', 'contacts', 'shortcuts', 'health'].some(t => topics.has(t))) {
        topics.add('encyclopedia')
    }
    if (weakDate && topics.size === 0) { topics.add('date') }
    return topics;
  }

  const input = root.querySelector('input');
  const chips = root.querySelector('.chips');
  const parts = root.querySelector('.parts');
  const total = root.querySelector('[data-total]');
  const verdict = root.querySelector('[data-verdict]');
  const fmt = n => Math.round(n).toLocaleString('en-US');
  function update() {
    const topics = [...match(input.value)].filter(t => tools[t]);
    const names = topics.flatMap(t => Object.keys(tools[t]));
    const toolTokens = names.length ? overhead + topics.flatMap(t => Object.values(tools[t])).reduce((a, b) => a + b, 0) : 0;
    const textTokens = base + topics.reduce((a, t) => a + notes[t], 0);
    const used = toolTokens + textTokens;
    chips.replaceChildren(...(names.length ? names : ['']).map(n => {
      const el = document.createElement(n ? 'code' : 'span');
      if (!n) el.className = 'none';
      el.textContent = n || 'No tools: the model answers from what it knows.';
      return el;
    }));
    const [a, b, c] = parts.children;
    a.style.setProperty('--v', toolTokens); a.style.display = toolTokens ? '' : 'none';
    b.style.setProperty('--v', textTokens); c.style.setProperty('--v', context - used);
    a.dataset.tip = `${fmt(toolTokens)} tokens|Tool definitions`;
    b.dataset.tip = `${fmt(textTokens)} tokens|Instructions`;
    c.dataset.tip = `${fmt(context - used)} tokens|Left for the conversation`;
    total.textContent = `about ${fmt(used)} of ${fmt(context)} tokens`;
    verdict.textContent = `With every tool attached it would be ${fmt(all)}.`;
  }
  input.addEventListener('input', update);
  root.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { input.value = b.textContent; update(); }));
  update();
})();
