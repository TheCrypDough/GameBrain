#include "StoryTake.h"
#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS
IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainStoryRehearsal, "GameBrain.Story.ApprovedTake",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainStoryRehearsal::RunTest(const FString& Parameters)
{
    using namespace GameBrainStory;
    Take Script;
    if (!TestTrue(TEXT("Load this project's words, camera paths and marks"), Script.Load())) return false;
    Clock Player;
    Player.Cut = Script.Cut;
    Player.Begin(false);
    Player.Advance(Script.Cut.Handoff);
    TestTrue(TEXT("The film makes the saved choice"), Player.Result() == Script.Cut.Film && !Player.Waiting());
    for (Route Side : {Route::Left, Route::Right})
    {
        for (bool Skip : {false, true})
        {
            Player.Begin(true);
            if (Skip) Player.Skip();
            else Player.Advance(4000);
            TestTrue(TEXT("Wait for a decision"), Player.Waiting() && !Player.IsRunning());
            TestTrue(TEXT("Use the control mark"), &Script.Sample(Player.View()) == &Script.Control);
            TestEqual(TEXT("Show the right cue"), Script.Caption(Player), Skip ? Script.Reminder : Script.Line);
            TestTrue(TEXT("Only one decision"), Player.Choose(Side) && !Player.Choose(Side));
            TestEqual(TEXT("Immediate reply"), Script.Caption(Player), Script.Outcome(Side).Reply);
            Player.Next();
            TestEqual(TEXT("Later consequence"), Script.Caption(Player), Script.Outcome(Side).Later);
            Player.Next();
            TestTrue(TEXT("Hold the last image"), Player.Ended() && Player.View().Index == Script.LeftTrack.Num() - 1);
        }
    }
    return true;
}
#endif
