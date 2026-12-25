/*
 * WeatherProvider interface. Weather is hidden unless WEATHER_ENABLED is set;
 * the Open-Meteo attribution must be shown wherever weather is displayed.
 */
export type WeatherForecast = {
  date: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipitationMm: number | null;
  kind: "forecast" | "archive_average";
  fetched_at: string;
};

export interface WeatherProvider {
  readonly name: string;
  readonly enabled: boolean;
  readonly attribution: string;
  forecast(input: { lat: number; lng: number; dateISO: string }): Promise<WeatherForecast | null>;
}

export class DisabledWeatherProvider implements WeatherProvider {
  readonly name = "disabled";
  readonly enabled = false;
  readonly attribution = "Weather data by Open-Meteo.com (CC BY 4.0)";

  async forecast(): Promise<WeatherForecast | null> {
    return null;
  }
}
