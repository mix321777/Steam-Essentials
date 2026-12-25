'use strict';

// Country codes used to query each storefront price group documented by Steamworks.
const steamMarkets = [
  ['US', 'USD', 'United States / USD'],
  ['DE', 'EUR', 'Euro region', 'eu', 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PT RO SK SI ES SE'],
  ['AE', 'AED', 'United Arab Emirates'],
  ['AU', 'AUD', 'Australia'],
  ['BR', 'BRL', 'Brazil'],
  ['CA', 'CAD', 'Canada'],
  ['CH', 'CHF', 'Switzerland'],
  ['CL', 'CLP', 'Chile'],
  ['CN', 'CNY', 'China'],
  ['CO', 'COP', 'Colombia'],
  ['CR', 'CRC', 'Costa Rica'],
  ['GB', 'GBP', 'United Kingdom'],
  ['HK', 'HKD', 'Hong Kong'],
  ['ID', 'IDR', 'Indonesia'],
  ['IL', 'ILS', 'Israel'],
  ['IN', 'INR', 'India'],
  ['JP', 'JPY', 'Japan'],
  ['KR', 'KRW', 'South Korea'],
  ['KW', 'KWD', 'Kuwait'],
  ['KZ', 'KZT', 'Kazakhstan'],
  ['MX', 'MXN', 'Mexico'],
  ['MY', 'MYR', 'Malaysia'],
  ['NO', 'NOK', 'Norway'],
  ['NZ', 'NZD', 'New Zealand'],
  ['PE', 'PEN', 'Peru'],
  ['PH', 'PHP', 'Philippines'],
  ['PL', 'PLN', 'Poland'],
  ['QA', 'QAR', 'Qatar'],
  ['RU', 'RUB', 'Russia'],
  ['SA', 'SAR', 'Saudi Arabia'],
  ['SG', 'SGD', 'Singapore'],
  ['TH', 'THB', 'Thailand'],
  ['TW', 'TWD', 'Taiwan'],
  ['UA', 'UAH', 'Ukraine'],
  ['UY', 'UYU', 'Uruguay'],
  ['VN', 'VND', 'Vietnam'],
  ['ZA', 'ZAR', 'South Africa'],
  ['AM', 'USD', 'CIS', 'am', 'AM AZ BY GE KG MD TJ TM UZ'],
  ['AR', 'USD', 'Latin America', 'ar', 'AR BZ BO EC SV GT GY HN NI PA PY SR VE'],
  ['TR', 'USD', 'Middle East & North Africa', 'tr', 'TR BH EG IQ JO LB OM PS YE DZ LY MA TN SD'],
  ['PK', 'USD', 'South Asia', 'pk', 'PK BD BT NP LK'],
].map(([country, currency, label, flag = country.toLowerCase(), members]) => ({
  country, currency, label, flag, members: members?.split(' ')
}));

function steamPriceMarket(country, currency) {
  return steamMarkets.find(market => market.country === country || market.members?.includes(country)) ||
    steamMarkets.find(market => market.currency === currency);
}

// Steam's ECurrency identifiers used in the validated cart's subtotal.
const steamCartCurrencies = [
  null, 'USD', 'GBP', 'EUR', 'CHF', 'RUB', 'PLN', 'BRL', 'JPY', 'NOK', 'IDR', 'MYR', 'PHP',
  'SGD', 'THB', 'VND', 'KRW', null, 'UAH', 'MXN', 'CAD', 'AUD', 'NZD', 'CNY', 'INR', 'CLP',
  'PEN', 'COP', 'ZAR', 'HKD', 'TWD', 'SAR', 'AED', null, null, 'ILS', null, 'KZT', 'KWD', 'QAR', 'CRC', 'UYU',
];
