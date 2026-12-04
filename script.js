// آدرس api پیدا کردن شهر
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
// آدرس api وضعیت هوا
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// مدت اعتبار حافظه‌ی موقت: ۳۰ دقیقه به میلی‌ ثانیه
const CACHE_DURATION = 30 * 60 * 1000;

// کلیدهای ذخیره‌انتخاب‌های کاربر
const UNIT_KEY = "temperatureUnit";
const RECENT_KEY = "recentCities";

// بیشترین تعداد شهرهای اخیر
const MAX_RECENT = 5;

// مشخصات شهر default که هنگام باز شدن صفحه نمایش داده می‌شود
const DEFAULT_CITY = {
  name: "تهران",
  admin1: "تهران",
  country: "ایران",
  latitude: 35.69439,
  longitude: 51.42151
};

// نگاشت کدهای وضعیت هوا به توضیح و نماد؛ فقط یک‌جا تعریف می‌شود
const WEATHER_TYPES = [
  { codes: [0], text: "صاف", icon: "☀️" },
  { codes: [1, 2], text: "کمی ابری", icon: "⛅" },
  { codes: [3], text: "ابری", icon: "☁️" },
  { codes: [45, 48], text: "مه", icon: "🌫️" },
  { codes: [51, 53, 55, 56, 57], text: "نم‌نم باران", icon: "🌦️" },
  { codes: [61, 63, 65, 66, 67], text: "باران", icon: "🌧️" },
  { codes: [71, 73, 75, 77], text: "برف", icon: "❄️" },
  { codes: [80, 81, 82], text: "رگبار باران", icon: "🌧️" },
  { codes: [85, 86], text: "رگبار برف", icon: "🌨️" },
  { codes: [95, 96, 99], text: "رعد و برق", icon: "⛈️" }
];

// elementهای فرم و پیام‌ها
const searchForm = document.querySelector("#search-form");
const cityInput = document.querySelector("#city-input");
const searchButton = document.querySelector("#search-button");
const messageBox = document.querySelector("#message");
const cityList = document.querySelector("#city-list");
const recentBox = document.querySelector("#recent-cities");
const unitButton = document.querySelector("#unit-button");

// elementهای کارت اصلی و پیش‌بینی
const weatherBox = document.querySelector("#weather");
const currentCard = document.querySelector("#current-card");
const cityNameElement = document.querySelector("#city-name");
const dataInfo = document.querySelector("#data-info");
const currentTemp = document.querySelector("#current-temp");
const apparentTemp = document.querySelector("#apparent-temp");
const humidity = document.querySelector("#humidity");
const windSpeed = document.querySelector("#wind-speed");
const currentIcon = document.querySelector("#current-icon");
const currentDescription = document.querySelector("#current-description");
const forecastBox = document.querySelector("#forecast");

// وضعیت برنامه: یکای دما، آخرین هوای نمایش‌داده‌شده و در حال دریافت بودن
let temperatureUnit = "C";
let currentWeather = null;
let isLoading = false;

// نمایش پیام در صفحه. متن خالی پیام را مخفی می‌کند
function showMessage(text) {
  messageBox.textContent = text;
  messageBox.hidden = text === "";
}

// پاک کردن نتیجه‌های جستجوی قبلی
function clearResults() {
  cityList.replaceChildren();
  cityList.hidden = true;
  weatherBox.hidden = true;
}

// ساخت یک element با کلاس و متن دلخواه
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// پیدا کردن توضیح و نماد متناسب با کد هوا
function getWeatherType(code) {
  const type = WEATHER_TYPES.find((item) => item.codes.includes(code));
  return type || { text: "نامشخص", icon: "❔" };
}

// ساخت متن هر شهر: نام، استان و کشور
function getCityLabel(city) {
  return [city.name, city.admin1, city.country].filter(Boolean).join("، ");
}

// تبدیل مدت زمان (میلی‌ثانیه) به متن دقیقه یا ساعت
function formatAge(age) {
  const minutes = Math.max(0, Math.floor(age / 60000));
  return minutes < 60 ? `${minutes} دقیقه` : `${Math.floor(minutes / 60)} ساعت`;
}

// ---------- یکای دما ----------

// خواندن یکای ذخیره‌ شده از انتخاب قبلی کاربر
function loadUnit() {
  try {
    temperatureUnit = localStorage.getItem(UNIT_KEY) === "F" ? "F" : "C";
  } catch (error) {
    console.error(error);
  }
}

// تبدیل دمای سلسیوس به یکای انتخابی و ساخت متن نمایش
function formatTemperature(celsius) {
  const value = temperatureUnit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  return `${Number(value.toFixed(1))}°${temperatureUnit}`;
}

// تنظیم متن دکمه متناسب با یکای فعلی
function updateUnitButton() {
  unitButton.textContent =
    temperatureUnit === "C" ? "نمایش به فارنهایت" : "نمایش به سلسیوس";
}

// تغییر یکا بدون ارسال تقاضای جدید
function toggleUnit() {
  temperatureUnit = temperatureUnit === "C" ? "F" : "C";

  try {
    localStorage.setItem(UNIT_KEY, temperatureUnit);
  } catch (error) {
    console.error(error);
  }

  updateUnitButton();

  // نمایش دوباره‌ی همان داده با یکای جدید
  if (currentWeather) {
    renderCurrent(currentWeather.city, currentWeather.data);
    renderForecast(currentWeather.data);
  }
}

// ---------- رابط‌ها ----------

// اولویت نوع مکان. هرچه جلوتر باشد مهمتر است (کدهای GeoNames)
const FEATURE_PRIORITY = ["PPLC", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPL", "PPLL", "PPLX"];

// گرفتن رتبه‌ی یک مکان. کد ناشناخته کمترین اولویت را دارد
function getFeatureRank(city) {
  const index = FEATURE_PRIORITY.indexOf(city.feature_code);
  return index === -1 ? FEATURE_PRIORITY.length : index;
}

// حذف نتیجه‌های همنام (نام شهر، استان و کشور یکسان) و نگه داشتن مهم‌ترین مکان
function removeDuplicateCities(cities) {
  const best = new Map();

  cities.forEach((city) => {
    const key = [city.name, city.admin1, city.country].join("|");
    const saved = best.get(key);

    // مکان جدید فقط در صورت اولویت بالاتر یا جمعیت بیشتر جایگزین می‌ شود
    const isBetter =
      !saved ||
      getFeatureRank(city) < getFeatureRank(saved) ||
      (getFeatureRank(city) === getFeatureRank(saved) &&
        (city.population || 0) > (saved.population || 0));

    if (isBetter) {
      best.set(key, city);
    }
  });

  return [...best.values()];
}

// گرفتن فهرست شهرها از سرویس
async function fetchCities(name) {
  const url = `${GEOCODING_URL}?name=${encodeURIComponent(name)}&count=5&language=fa`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`);
  }

  const data = await response.json();

  // اگر شهری پیدا نشود، فیلد results در پاسخ وجود ندارد
  return removeDuplicateCities(data.results || []);
}

// گرفتن وضعیت هوا با مختصات شهر
async function fetchWeather(city) {
  const url = `${FORECAST_URL}?latitude=${city.latitude}&longitude=${city.longitude}` +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&timezone=auto&forecast_days=7";

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`);
  }

  return response.json();
}

// ---------- حافظه‌ موقت ----------

// ساخت کلید ذخیره از مختصات شهر
function getCacheKey(city) {
  return `weather:${city.latitude},${city.longitude}`;
}

// خواندن داده‌ی ذخیره‌شده: اگر نبود یا خراب بود null برمی‌گرداند
function readCache(city) {
  try {
    const cached = JSON.parse(localStorage.getItem(getCacheKey(city)));
    return cached && cached.data && cached.savedAt ? cached : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// ذخیره‌ پاسخ هوا همراه با زمان دریافت
function saveCache(city, data) {
  try {
    const entry = { data: data, savedAt: Date.now() };
    localStorage.setItem(getCacheKey(city), JSON.stringify(entry));
  } catch (error) {
    // خطای ذخیره‌سازی نباید جلوی نمایش هوا را بگیرد
    console.error(error);
  }
}

// ---------- شهرهای اخیر ----------

// خواندن فهرست شهرهای اخیر از حافظه
function loadRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY));

    // فقط موردهایی که مختصات معتبر دارند نگه داشته می‌ شوند
    return Array.isArray(list)
      ? list.filter((c) => c && typeof c.latitude === "number" && typeof c.longitude === "number")
      : [];
  } catch (error) {
    console.error(error);
    return [];
  }
}

// نمایش دکمه‌ هر شهری که جزو لیست شهر های اخیر است، زیر فرم
function renderRecentCities() {
  recentBox.replaceChildren();

  loadRecent().forEach((city) => {
    const button = createElement("button", "", getCityLabel(city));
    button.type = "button";
    button.title = getCityLabel(city);

    // کلیک مستقیم مشخصات هوا را نشان می‌ دهد و رابط اول را صدا نمی‌ زند
    button.addEventListener("click", () => selectCity(city));
    recentBox.append(button);
  });
}

// افزودن شهر به ابتدای فهرست اخیر، بدون تکرار و حداکثر پنج مورد
function addRecentCity(city) {
  const entry = {
    name: city.name,
    admin1: city.admin1,
    country: city.country,
    latitude: city.latitude,
    longitude: city.longitude
  };

  const others = loadRecent().filter(
    (item) => item.latitude !== entry.latitude || item.longitude !== entry.longitude
  );
  const list = [entry, ...others].slice(0, MAX_RECENT);

  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch (error) {
    console.error(error);
  }

  renderRecentCities();
}

// ---------- نمایش ----------

// نمایش اطلاعات کارت هوای فعلی
function renderCurrent(city, data) {
  const current = data.current;
  const units = data.current_units;
  const type = getWeatherType(current.weather_code);

  cityNameElement.textContent = [city.name, city.country].filter(Boolean).join("، ");
  currentTemp.textContent = formatTemperature(current.temperature_2m);
  apparentTemp.textContent = formatTemperature(current.apparent_temperature);
  humidity.textContent = `${current.relative_humidity_2m}${units.relative_humidity_2m}`;
  windSpeed.textContent = `${current.wind_speed_10m} ${units.wind_speed_10m}`;
  currentIcon.textContent = type.icon;
  currentDescription.textContent = type.text;

  // تعیین ظاهر روز یا شب 
  currentCard.classList.toggle("day", current.is_day === 1);
  currentCard.classList.toggle("night", current.is_day === 0);
}

// گرفتن نام روز هفته. ساعت ظهر از جابه‌جا شدن تاریخ جلوگیری می‌ کند
function getDayName(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("fa-IR", { weekday: "long" });
}

// ساخت کارت‌ های پیش‌بینی هفت روز
function renderForecast(data) {
  const daily = data.daily;
  forecastBox.replaceChildren();

  daily.time.forEach((date, index) => {
    const type = getWeatherType(daily.weather_code[index]);
    const rain = daily.precipitation_probability_max[index];
    const card = createElement("article", "forecast-card", "");

    // کارت اول کلمه‌ی امروز را نشان می‌دهد
    const dayName = index === 0 ? "امروز" : getDayName(date);

    const icon = createElement("span", "forecast-icon", type.icon);
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", type.text);
    icon.title = type.text;

    // احتمال بارش ممکن است مقدار نداشته باشد
    const rainElement = createElement("span", "forecast-rain", "بارش: ");
    rainElement.append(createElement("bdi", "", rain === null || rain === undefined ? "نامشخص" : `${rain}%`));

    const maxElement = createElement("span", "forecast-max", "بیشینه: ");
    maxElement.append(createElement("bdi", "", formatTemperature(daily.temperature_2m_max[index])));

    const minElement = createElement("span", "forecast-min", "کمینه: ");
    minElement.append(createElement("bdi", "", formatTemperature(daily.temperature_2m_min[index])));

    card.append(
      createElement("span", "forecast-day", dayName),
      icon,
      rainElement,
      maxElement,
      minElement
    );
    forecastBox.append(card);
  });
}

// نمایش کارت اصلی و پیش‌بینی
function showWeather(city, data, infoText) {
  currentWeather = { city: city, data: data };
  renderCurrent(city, data);
  renderForecast(data);
  dataInfo.textContent = infoText;
  weatherBox.hidden = false;
  showMessage("");
}

// نمایش فهرست نتایج جستجو برای انتخاب کاربر
function showCityList(cities) {
  cities.forEach((city) => {
    const item = document.createElement("li");
    const button = createElement("button", "", getCityLabel(city));

    button.type = "button";
    button.addEventListener("click", () => selectCity(city));

    item.append(button);
    cityList.append(item);
  });

  cityList.hidden = false;
}

// نمایش هوای شهر از حافظه‌ موقت یا سرویس
async function selectCity(city, remember = true) {
  // از دو تقاضای همزمان جلوگیری می‌ شود
  if (isLoading) {
    return;
  }

  isLoading = true;
  cityList.hidden = true;
  weatherBox.hidden = true;

  const cached = readCache(city);
  const age = cached ? Date.now() - cached.savedAt : null;
  let shown = false;

  try {
    if (cached && age >= 0 && age < CACHE_DURATION) {
      // داده‌ی تازه بدون تقاضای جدید نمایش داده می‌ شود
      showWeather(city, cached.data, `از حافظه‌ی موقت؛ دریافت‌شده ${formatAge(age)} پیش`);
      shown = true;
    } else {
      searchButton.disabled = true;
      showMessage("در حال دریافت وضعیت هوا...");

      try {
        const data = await fetchWeather(city);
        saveCache(city, data);
        showWeather(city, data, "");
        shown = true;
      } catch (error) {
        console.error(error);

        if (cached) {
          // اگر داده‌ی قدیمی تری از همین شهر باشد، با برچسب نمایش داده می‌ شود
          showWeather(city, cached.data, `داده‌ی قدیمی؛ دریافت‌شده ${formatAge(Math.max(0, age))} پیش`);
          showMessage("اتصال به سرویس ناموفق بود؛ داده‌ی قدیمی نمایش داده شد.");
          shown = true;
        } else {
          showMessage("دریافت وضعیت هوا ناموفق بود. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.");
        }
      } finally {
        searchButton.disabled = false;
      }
    }
  } finally {
    isLoading = false;
  }

  // فقط شهری که هوایش نمایش داده شده به فهرست rercent می‌ رود
  if (shown && remember) {
    addRecentCity(city);
  }
}

// مدیریت ارسال فرم جستجو
async function handleSearch(event) {
  // جلوگیری از بارگذاری دوباره‌ی صفحه
  event.preventDefault();

  const name = cityInput.value.trim();
  clearResults();

  // برای کادر خالی تقاضایی فرستاده نمی‌ شود
  if (!name) {
    showMessage("لطفاً نام شهر را وارد کنید.");
    return;
  }

  searchButton.disabled = true;
  showMessage("در حال جستجو...");

  try {
    const cities = await fetchCities(name);

    if (cities.length === 0) {
      showMessage("شهری با این نام پیدا نشد");
    } else if (cities.length === 1) {
      await selectCity(cities[0]);
    } else {
      showMessage("شهر موردنظر را انتخاب کنید.");
      showCityList(cities);
    }
  } catch (error) {
    console.error(error);
    showMessage("دریافت اطلاعات ناموفق بود. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.");
  } finally {
    // دکمه در هر حالت دوباره فعال می‌ شود
    searchButton.disabled = false;
  }
}

// اتصال رویدادها
searchForm.addEventListener("submit", handleSearch);
unitButton.addEventListener("click", toggleUnit);

// راه‌اندازی اولیه: یکا، شهرهای اخیر و سپس شهر پیش‌ فرض (باید آخر باشد)
loadUnit();
updateUnitButton();
renderRecentCities();
selectCity(DEFAULT_CITY, false);