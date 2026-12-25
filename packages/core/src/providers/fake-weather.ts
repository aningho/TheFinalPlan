/*
 * Fake WeatherProvider for tests.
 */
import type { WeatherForecast, WeatherProvider } from "./weather";

export class FakeWeatherProvider implements WeatherProvider {
  readonly name = "fake_weather";
  readonly enabled: boolean;
  readonly attribution = "Weather data by Open-Meteo.com (CC BY 4.0)";
  forecasts: Record<string, WeatherForecast>;

  constructor(options: { enabled?: boolean; forecasts?: Record<string, WeatherForecast> } = {}) {
    this.enabled = options.enabled ?? true;
    this.forecasts = options.forecasts ?? {};
  }

  async forecast(input: { lat: number; lng: number; dateISO: string }): Promise<WeatherForecast | null> {
    return this.forecasts[input.dateISO] ?? null;
  }
}
