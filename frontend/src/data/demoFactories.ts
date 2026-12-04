import type { IndustrialFacility } from '../types';

/**
 * Illustrative demo-only industrial facility locations placed along the
 * fictional Aurelia River corridor for proximity awareness.
 * These are synthetic demo entries — not real businesses, live discharge
 * readings, or proof of pollution.
 */
export const DEMO_INDUSTRIAL_FACILITIES: IndustrialFacility[] = [
  {
    id: 'FAC-01',
    name: 'Pinecrest Timber & Paper Mill (Demo)',
    industry_type: 'Paper & Pulp',
    latitude: 30.1137,
    longitude: 78.1986,
    river_id: 'demo-aurelia',
    approx_distance_km: 0.8,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-02',
    name: 'NorthWeir Polymer & Chemical Works (Demo)',
    industry_type: 'Chemical',
    latitude: 30.0809,
    longitude: 78.2342,
    river_id: 'demo-aurelia',
    approx_distance_km: 0.5,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-03',
    name: 'Riverview Textile Dyeing Plant (Demo)',
    industry_type: 'Textile',
    latitude: 30.0516,
    longitude: 78.3166,
    river_id: 'demo-aurelia',
    approx_distance_km: 1.1,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-04',
    name: 'Silverbridge Agri-Food Processing (Demo)',
    industry_type: 'Food Processing',
    latitude: 30.0098,
    longitude: 78.3557,
    river_id: 'demo-aurelia',
    approx_distance_km: 0.6,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-05',
    name: 'Cedar Valley Metal Finishing Co. (Demo)',
    industry_type: 'Metal Processing',
    latitude: 29.959,
    longitude: 78.4735,
    river_id: 'demo-aurelia',
    approx_distance_km: 1.3,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-06',
    name: 'Eastbank Packaging & Pulp Facility (Demo)',
    industry_type: 'Paper & Packaging',
    latitude: 29.8921,
    longitude: 78.548,
    river_id: 'demo-aurelia',
    approx_distance_km: 0.7,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
  {
    id: 'FAC-07',
    name: 'Millbrook Beverage & Canning Works (Demo)',
    industry_type: 'Food Processing',
    latitude: 29.8472,
    longitude: 78.6512,
    river_id: 'demo-aurelia',
    approx_distance_km: 0.9,
    monitoring_status: 'Demo / Unverified',
    is_demo: true,
  },
];
