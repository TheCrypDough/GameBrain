#include "EnvironmentModel.h"
#include "RescueRules.h"
#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS
IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainRescue, "GameBrain.Environment.SeaRescue",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainRescue::RunTest(const FString& Parameters)
{
    GameBrainRescue::Run Boat;
    Boat.chart = { {{0, -32}, {28, -32}}, 6, 3, .45, false };
    Boat.Reset(0);
    auto Flat = [](double, double) { return 0.; };
    GameBrainWeather::State Weather{};
    Weather.current.east = 2;
    Boat.Advance(.1, 0, 0, Weather, Flat);
    TestTrue(TEXT("The chart stays fixed as the active raft drifts"), Boat.Target().x > .19 && Boat.chart.rafts[0].x == 0);
    Boat.Reset(0);
    Boat.Z = -32;
    Boat.Advance(.1, 0, 0, {}, Flat);
    TestTrue(TEXT("A brief contact is insufficient"), Boat.Aboard == 0 && Boat.Alongside > 0);
    for (int I = 0; I < 4; ++I) Boat.Advance(.1, 0, 0, {}, Flat);
    TestTrue(TEXT("The next crew becomes active"), Boat.Aboard == 1 && Boat.Target().x == 28);
    Boat.X = 28;
    for (int I = 0; I < 5; ++I) Boat.Advance(.1, 0, 0, {}, Flat);
    TestTrue(TEXT("All crews are aboard"), Boat.Finished());
    Boat.Reset(0);
    TestTrue(TEXT("Restart restores the chart and clock"), !Boat.Finished() && Boat.Target().x == 0 && Boat.Elapsed == 0);
    return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainWeatherField, "GameBrain.Environment.WeatherAndCoast",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainWeatherField::RunTest(const FString& Parameters)
{
    using namespace GameBrainWeather;
    Profile profile;
    profile.seed = 17;
    profile.waterLevel = .5;
    profile.stormBase = 430;
    profile.stormDepth = 600;
    profile.thunder = true;
    profile.frames = { { 0, 3, 0, 4, 30, 1000, 2, 1, 0 }, { 10, 7, 0, 4, 50, 200, 5, 3, 2 } };
    const auto state = sample(profile, 5);
    TestTrue(TEXT("Current and wind integrate across a changing timeline"),
        FMath::IsNearlyEqual(state.drift.east, 7.5) && FMath::IsNearlyEqual(state.windDrift.east, 20.0));
    const auto bands = waves(profile.seed, 6, 20);
    const std::array<double, 7> dry = { -.3, .05, .3, .1, 1, 1, 1 };
    const std::array<double, 7> shallow = { .3, .05, .3, .1, 1, 1, 1 };
    TestTrue(TEXT("Dry cells never displace and shallow cells never exceed the breaker limit"),
        water(profile, bands, state, 2, 1, &dry) == profile.waterLevel &&
        FMath::Abs(water(profile, bands, state, 2, 1, &shallow) - profile.waterLevel) <= .117 + 1e-8);
    const auto event = strike(profile, 3);
    Region region{ 3, 2, -20, -10, 20, 10, {1, 3, -1, 4, 1, 0} };
    TestTrue(TEXT("Regional water respects terrain, buildings and dry cells"),
        region.valid() && FMath::IsNearlyEqual(region.depth(0, 0), 2.0) &&
        region.canEnter(-15, 0, -1, profile.waterLevel) && !region.canEnter(-15, 0, 3, profile.waterLevel) &&
        !region.canEnter(19, 0, -1, profile.waterLevel));
    TestTrue(TEXT("The same storm slot produces a timed lightning flash"),
        event.at > 24 && event.at < 32 && flash(event, event.at) > 0 && flash(event, event.at + 1) == 0);
    return true;
}
#endif
