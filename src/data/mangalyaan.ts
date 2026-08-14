/**
 * Factual reference data for India's Mars Orbiter Mission (Mangalyaan).
 * Sources: ISRO mission pages, ISRO annual reports, NASA/JPL mission catalogue,
 * NASA Space Science Data Coordinated Archive (NSSDCA ID 2013-060A).
 * Nothing in this file is invented; figures that are approximate are marked.
 */

export const MISSION_FACTS = [
  { k: "MISSION", v: "Mars Orbiter Mission (MOM)" },
  { k: "COMMON NAME", v: "Mangalyaan" },
  { k: "AGENCY", v: "Indian Space Research Organisation (ISRO)" },
  { k: "COUNTRY", v: "India" },
  { k: "MISSION TYPE", v: "Mars Orbiter — technology demonstrator" },
  { k: "DESTINATION", v: "Mars" },
  { k: "LAUNCH DATE", v: "5 November 2013" },
  { k: "LAUNCH VEHICLE", v: "PSLV-C25 (PSLV-XL)" },
  { k: "LAUNCH SITE", v: "Satish Dhawan Space Centre, Sriharikota" },
  { k: "TRANS-MARS INJECTION", v: "1 December 2013" },
  { k: "MARS ORBIT INSERTION", v: "24 September 2014" },
  { k: "LAUNCH MASS", v: "1,337.2 kg (852 kg propellant)" },
  { k: "NSSDCA ID", v: "2013-060A" },
] as const;

export const MISSION_OBJECTIVES = [
  "Technology demonstration: design, realisation and operation of an interplanetary spacecraft — Earth-bound orbit raising, trans-Mars injection, deep-space navigation, and Mars orbit insertion.",
  "Demonstrate autonomy of the spacecraft during long communication delays and eclipses far from Earth.",
  "Scientific exploration of Mars surface features, morphology, mineralogy and the Martian atmosphere with an indigenous 15 kg payload suite.",
  "Search for methane in the Martian atmosphere as a possible marker of biological or geological activity.",
];

export const PAYLOAD_INSTRUMENTS = [
  {
    name: "MCC — Mars Colour Camera",
    purpose: "Optical imaging of the Martian surface and atmosphere",
    studied:
      "Surface features, morphology, dust storms and weather events; also imaged the Martian moons. Provided context imagery for the other instruments.",
  },
  {
    name: "TIS — Thermal Infrared Imaging Spectrometer",
    purpose: "Thermal emission mapping",
    studied:
      "Surface temperature and thermal emissivity, used to infer surface composition and mineralogy across day and night.",
  },
  {
    name: "MSM — Methane Sensor for Mars",
    purpose: "Detection of atmospheric methane",
    studied:
      "Measured reflected solar radiation in a methane absorption band to search for methane and map albedo. No confirmed methane detection was reported.",
  },
  {
    name: "MENCA — Mars Exospheric Neutral Composition Analyser",
    purpose: "Neutral particle mass spectrometry",
    studied:
      "Composition and density of neutral particles in the Martian exosphere over the 1–300 amu range.",
  },
  {
    name: "LAP — Lyman Alpha Photometer",
    purpose: "Hydrogen / deuterium photometry",
    studied:
      "Relative abundance of deuterium and hydrogen in the upper atmosphere, constraining how Mars lost its water.",
  },
] as const;

export const HISTORICAL_TIMELINE = [
  {
    date: "5 NOV 2013",
    title: "LAUNCH — PSLV-C25",
    body: "PSLV-XL lifted off from the First Launch Pad at Satish Dhawan Space Centre and placed the orbiter in a highly elliptical Earth parking orbit of roughly 246 × 23,566 km.",
  },
  {
    date: "NOV 2013",
    title: "EARTH-BOUND ORBIT RAISING",
    body: "A series of six perigee burns with the 440 N Liquid Apogee Motor progressively raised apogee to about 192,874 km. One burn under-performed and was supplemented.",
  },
  {
    date: "1 DEC 2013",
    title: "TRANS-MARS INJECTION",
    body: "A long perigee burn placed the spacecraft on a heliocentric trajectory towards Mars, leaving Earth's sphere of influence.",
  },
  {
    date: "DEC 2013 – SEP 2014",
    title: "INTERPLANETARY CRUISE",
    body: "About 300 days of deep-space cruise with trajectory correction manoeuvres and long-duration autonomous operation.",
  },
  {
    date: "24 SEP 2014",
    title: "MARS ORBIT INSERTION",
    body: "The Liquid Apogee Motor was restarted after 300 days of dormancy for a retro burn of roughly 1,099 m/s, placing Mangalyaan in Mars orbit. India became the first nation to succeed at Mars on its first attempt.",
  },
  {
    date: "2014 – 2022",
    title: "MARS ORBIT OPERATIONS",
    body: "Designed for a six-month technology-demonstration life, the orbiter operated for about eight years, returning imagery and atmospheric data before contact was lost.",
  },
] as const;

export const ISRO_INFO = [
  "The Indian Space Research Organisation is the national space agency of India, established in 1969 and headquartered in Bengaluru. It operates under the Department of Space.",
  "ISRO develops its own launch vehicles — the PSLV, GSLV and LVM3 families — and a broad range of communication, navigation, Earth observation and scientific satellites.",
  "The Polar Satellite Launch Vehicle (PSLV) in its extended-strap-on XL configuration launched both Chandrayaan-1 and the Mars Orbiter Mission.",
  "Mangalyaan was executed on a modest budget and a short development schedule, and made India the fourth space power to reach Mars orbit after the Soviet Union, the United States and the European Space Agency.",
];

export const SOURCES = [
  { label: "ISRO — Mars Orbiter Mission", url: "https://www.isro.gov.in/MarsOrbiterMissionSpacecraft.html" },
  { label: "ISRO — PSLV-C25 / MOM launch", url: "https://www.isro.gov.in/PSLVC25_MOM.html" },
  { label: "NASA NSSDCA — Mars Orbiter Mission (2013-060A)", url: "https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=2013-060A" },
  { label: "NASA Science — Mars missions catalogue", url: "https://science.nasa.gov/mission/mars-orbiter-mission/" },
  { label: "ESA — Mars Express / Mars environment reference", url: "https://www.esa.int/Science_Exploration/Space_Science/Mars_Express" },
];
